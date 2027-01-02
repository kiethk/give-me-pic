package com.givemepic.backend.studio.service;

import com.givemepic.backend.billing.service.QuotaService;
import com.givemepic.backend.chat.dto.CitationResponse;
import com.givemepic.backend.media.entity.Media;
import com.givemepic.backend.media.repository.MediaRepository;
import com.givemepic.backend.studio.dto.FlashcardDeckDetailResponse;
import com.givemepic.backend.studio.dto.FlashcardDeckSummary;
import com.givemepic.backend.studio.dto.FlashcardItemResponse;
import com.givemepic.backend.studio.dto.GenerateDeckRequest;
import com.givemepic.backend.studio.dto.GenerateGuideRequest;
import com.givemepic.backend.studio.dto.GenerateQuizRequest;
import com.givemepic.backend.studio.dto.QuizAttemptAnswer;
import com.givemepic.backend.studio.dto.QuizAttemptResponse;
import com.givemepic.backend.studio.dto.QuizDetailResponse;
import com.givemepic.backend.studio.dto.QuizQuestionResponse;
import com.givemepic.backend.studio.dto.QuizSummary;
import com.givemepic.backend.studio.dto.StudioOutputLanguage;
import com.givemepic.backend.studio.dto.StudioOverviewResponse;
import com.givemepic.backend.studio.dto.StudyGuideResponse;
import com.givemepic.backend.studio.dto.StudyGuideSummary;
import com.givemepic.backend.studio.dto.SubmitQuizAttemptRequest;
import com.givemepic.backend.studio.dto.UpdateStudioTitleRequest;
import com.givemepic.backend.studio.dto.UpdateStudyGuideRequest;
import com.givemepic.backend.studio.entity.Flashcard;
import com.givemepic.backend.studio.entity.FlashcardDeck;
import com.givemepic.backend.studio.entity.Quiz;
import com.givemepic.backend.studio.entity.QuizAttempt;
import com.givemepic.backend.studio.entity.QuizQuestion;
import com.givemepic.backend.studio.entity.StudyGuide;
import com.givemepic.backend.studio.event.StudioGenerationRequestedEvent;
import com.givemepic.backend.studio.repository.FlashcardDeckRepository;
import com.givemepic.backend.studio.repository.FlashcardRepository;
import com.givemepic.backend.studio.repository.QuizAttemptRepository;
import com.givemepic.backend.studio.repository.QuizQuestionRepository;
import com.givemepic.backend.studio.repository.QuizRepository;
import com.givemepic.backend.studio.repository.StudyGuideRepository;
import com.givemepic.backend.subject.repository.SubjectRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class StudioService {

    private static final int MAX_CONCURRENT_GENERATING_JOBS = 2;
    private static final String STATUS_GENERATING = "generating";
    private static final String STATUS_READY = "ready";

    private static final Pattern INLINE_MD_IMAGE_PATTERN = Pattern.compile("!\\[[^\\]]*]\\(([^)]*)\\)");
    private static final Pattern REF_MD_IMAGE_PATTERN = Pattern.compile("!\\[[^\\]]*]\\[[^\\]]*]");
    private static final Pattern ALLOWED_CROP_URL_PATTERN = Pattern.compile(
            "^/api/media/([0-9a-fA-F-]{36})/blocks/([0-9a-fA-F-]{36})/crop$"
    );
    private static final Pattern DANGEROUS_HTML_OR_URI_PATTERN = Pattern.compile(
            "(?i)(<\\s*(img|script|iframe|object|embed|svg)\\b|javascript\\s*:)"
    );

    private final StudyGuideRepository studyGuideRepository;
    private final FlashcardDeckRepository flashcardDeckRepository;
    private final FlashcardRepository flashcardRepository;
    private final QuizRepository quizRepository;
    private final QuizQuestionRepository quizQuestionRepository;
    private final QuizAttemptRepository quizAttemptRepository;
    private final SubjectRepository subjectRepository;
    private final MediaRepository mediaRepository;
    private final StudioContextBuilder studioContextBuilder;
    private final StudioCitationHydrator citationHydrator;
    private final QuotaService quotaService;
    private final ApplicationEventPublisher eventPublisher;

    @Transactional(readOnly = true)
    public StudioOverviewResponse getOverview(UUID userId, UUID subjectId) {
        if (subjectId != null) {
            subjectRepository.findByIdAndUserId(subjectId, userId)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Subject not found"));
        }

        Instant now = Instant.now();
        long dueCount = subjectId != null
                ? flashcardRepository.countDueByUserIdAndSubjectId(userId, subjectId, now)
                : flashcardRepository.countByUserIdAndNextReviewAtLessThanEqual(userId, now);

        List<StudyGuideSummary> guides = subjectId != null
                ? studyGuideRepository.findOverviewByUserIdAndSubjectId(userId, subjectId)
                : studyGuideRepository.findOverviewByUserId(userId);

        List<FlashcardDeckSummary> decks = subjectId != null
                ? flashcardDeckRepository.findOverviewByUserIdAndSubjectId(userId, subjectId, now)
                : flashcardDeckRepository.findOverviewByUserId(userId, now);

        List<QuizRepository.QuizOverviewRow> quizRows = subjectId != null
                ? quizRepository.findOverviewByUserIdAndSubjectId(userId, subjectId)
                : quizRepository.findOverviewByUserId(userId);

        List<QuizSummary> quizzes = quizRows.stream()
                .map(row -> new QuizSummary(
                        row.getId(),
                        row.getSubjectId(),
                        row.getTitle(),
                        row.getStatus(),
                        row.getErrorMessage(),
                        row.getQuestionCount(),
                        row.getLastScore(),
                        row.getLastTotal(),
                        row.getUpdatedAt()
                ))
                .toList();

        return new StudioOverviewResponse(dueCount, guides, decks, quizzes);
    }

    @Transactional
    public StudyGuideResponse generateGuide(UUID userId, GenerateGuideRequest request) {
        StudioOutputLanguage outputLanguage = StudioOutputLanguage.fromCode(request.outputLanguage());
        assertConcurrentLimit(userId);
        List<UUID> resolvedMediaIds = studioContextBuilder.validateAndResolveMediaIds(
                userId, request.subjectId(), request.mediaIds());
        String quotaYearMonth = quotaService.consumeStudioGenerationQuota(userId);

        String title = resolveInitialTitle(request.title(), "Study Guide");
        StudyGuide guide = studyGuideRepository.save(StudyGuide.builder()
                .userId(userId)
                .subjectId(request.subjectId())
                .title(title)
                .contentMarkdown("")
                .sourceMediaIds(resolvedMediaIds)
                .citationsJson(List.of())
                .quotaYearMonth(quotaYearMonth)
                .status(STATUS_GENERATING)
                .build());

        eventPublisher.publishEvent(new StudioGenerationRequestedEvent(
                StudioGenerationService.TYPE_GUIDE,
                guide.getId(),
                userId,
                request.subjectId(),
                resolvedMediaIds,
                0,
                quotaYearMonth,
                outputLanguage.code()
        ));

        return toStudyGuideResponse(guide, List.of());
    }

    @Transactional(readOnly = true)
    public StudyGuideResponse getGuide(UUID userId, UUID guideId) {
        StudyGuide guide = studyGuideRepository.findByIdAndUserId(guideId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Study guide not found"));
        List<CitationResponse> citations = citationHydrator.hydrateGuideCitations(userId, guide.getCitationsJson());
        return toStudyGuideResponse(guide, citations);
    }

    @Transactional
    public StudyGuideResponse updateGuide(UUID userId, UUID guideId, UpdateStudyGuideRequest request) {
        if (request == null || (request.title() == null && request.contentMarkdown() == null)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "title or contentMarkdown is required");
        }
        StudyGuide guide = studyGuideRepository.findByIdAndUserId(guideId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Study guide not found"));
        if (STATUS_GENERATING.equals(guide.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Cannot edit study guide while generation is in progress");
        }

        if (request.title() != null) {
            String trimmedTitle = request.title().trim();
            if (trimmedTitle.isEmpty()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Title must not be blank");
            }
            if (DANGEROUS_HTML_OR_URI_PATTERN.matcher(trimmedTitle).find()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Title contains disallowed markup");
            }
            guide.setTitle(trimmedTitle);
        }

        if (request.contentMarkdown() != null) {
            validateGuideMarkdown(userId, request.contentMarkdown());
            guide.setContentMarkdown(request.contentMarkdown());
        }

        StudyGuide saved = studyGuideRepository.save(guide);
        List<CitationResponse> citations = citationHydrator.hydrateGuideCitations(userId, saved.getCitationsJson());
        return toStudyGuideResponse(saved, citations);
    }

    @Transactional
    public void deleteGuide(UUID userId, UUID guideId) {
        StudyGuide guide = studyGuideRepository.findByIdAndUserId(guideId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Study guide not found"));
        if (STATUS_GENERATING.equals(guide.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Cannot delete study guide while generation is in progress");
        }
        studyGuideRepository.delete(guide);
    }

    @Transactional
    public FlashcardDeckDetailResponse generateDeck(UUID userId, GenerateDeckRequest request) {
        StudioOutputLanguage outputLanguage = StudioOutputLanguage.fromCode(request.outputLanguage());
        assertConcurrentLimit(userId);
        List<UUID> resolvedMediaIds = studioContextBuilder.validateAndResolveMediaIds(
                userId, request.subjectId(), request.mediaIds());
        String quotaYearMonth = quotaService.consumeStudioGenerationQuota(userId);

        int requestedCount = request.cardCount() != null ? request.cardCount() : 12;
        String title = resolveInitialTitle(request.title(), "Flashcard Deck");
        FlashcardDeck deck = flashcardDeckRepository.save(FlashcardDeck.builder()
                .userId(userId)
                .subjectId(request.subjectId())
                .title(title)
                .sourceMediaIds(resolvedMediaIds)
                .quotaYearMonth(quotaYearMonth)
                .status(STATUS_GENERATING)
                .build());

        eventPublisher.publishEvent(new StudioGenerationRequestedEvent(
                StudioGenerationService.TYPE_DECK,
                deck.getId(),
                userId,
                request.subjectId(),
                resolvedMediaIds,
                requestedCount,
                quotaYearMonth,
                outputLanguage.code()
        ));

        return new FlashcardDeckDetailResponse(
                deck.getId(),
                deck.getSubjectId(),
                deck.getTitle(),
                deck.getSourceMediaIds(),
                deck.getStatus(),
                deck.getErrorMessage(),
                0L,
                0L,
                List.of(),
                deck.getCreatedAt(),
                deck.getUpdatedAt()
        );
    }

    @Transactional(readOnly = true)
    public FlashcardDeckDetailResponse getDeck(UUID userId, UUID deckId) {
        FlashcardDeck deck = flashcardDeckRepository.findByIdAndUserId(deckId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Flashcard deck not found"));

        List<Flashcard> cards = flashcardRepository.findByDeckIdOrderByCardIndexAsc(deck.getId());
        List<FlashcardItemResponse> hydratedCards = hydrateFlashcards(userId, cards);

        Instant now = Instant.now();
        long dueCount = cards.stream()
                .filter(c -> c.getNextReviewAt() != null && !c.getNextReviewAt().isAfter(now))
                .count();

        return new FlashcardDeckDetailResponse(
                deck.getId(),
                deck.getSubjectId(),
                deck.getTitle(),
                deck.getSourceMediaIds(),
                deck.getStatus(),
                deck.getErrorMessage(),
                cards.size(),
                dueCount,
                hydratedCards,
                deck.getCreatedAt(),
                deck.getUpdatedAt()
        );
    }

    @Transactional(readOnly = true)
    public List<FlashcardItemResponse> getDueFlashcards(UUID userId, UUID subjectId) {
        if (subjectId != null) {
            subjectRepository.findByIdAndUserId(subjectId, userId)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Subject not found"));
        }
        Instant now = Instant.now();
        List<Flashcard> dueCards = subjectId != null
                ? flashcardRepository.findTop50DueByUserIdAndSubjectId(userId, subjectId, now)
                : flashcardRepository.findTop50ByUserIdAndNextReviewAtLessThanEqualOrderByNextReviewAtAsc(userId, now);

        return hydrateFlashcards(userId, dueCards);
    }

    @Transactional
    public FlashcardDeckDetailResponse updateDeck(UUID userId, UUID deckId, UpdateStudioTitleRequest request) {
        if (request == null || request.title() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Title must not be blank");
        }
        FlashcardDeck deck = flashcardDeckRepository.findByIdAndUserId(deckId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Flashcard deck not found"));
        if (STATUS_GENERATING.equals(deck.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Cannot rename flashcard deck while generation is in progress");
        }
        String trimmedTitle = request.title().trim();
        if (trimmedTitle.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Title must not be blank");
        }
        if (DANGEROUS_HTML_OR_URI_PATTERN.matcher(trimmedTitle).find()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Title contains disallowed markup");
        }
        deck.setTitle(trimmedTitle);
        FlashcardDeck saved = flashcardDeckRepository.save(deck);
        return getDeck(userId, saved.getId());
    }

    @Transactional
    public void deleteDeck(UUID userId, UUID deckId) {
        FlashcardDeck deck = flashcardDeckRepository.findByIdAndUserId(deckId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Flashcard deck not found"));
        if (STATUS_GENERATING.equals(deck.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Cannot delete flashcard deck while generation is in progress");
        }
        flashcardDeckRepository.delete(deck);
    }

    @Transactional
    public QuizDetailResponse generateQuiz(UUID userId, GenerateQuizRequest request) {
        StudioOutputLanguage outputLanguage = StudioOutputLanguage.fromCode(request.outputLanguage());
        assertConcurrentLimit(userId);
        List<UUID> resolvedMediaIds = studioContextBuilder.validateAndResolveMediaIds(
                userId, request.subjectId(), request.mediaIds());
        String quotaYearMonth = quotaService.consumeStudioGenerationQuota(userId);

        int requestedCount = request.questionCount() != null ? request.questionCount() : 10;
        String title = resolveInitialTitle(request.title(), "Practice Quiz");
        Quiz quiz = quizRepository.save(Quiz.builder()
                .userId(userId)
                .subjectId(request.subjectId())
                .title(title)
                .sourceMediaIds(resolvedMediaIds)
                .quotaYearMonth(quotaYearMonth)
                .status(STATUS_GENERATING)
                .build());

        eventPublisher.publishEvent(new StudioGenerationRequestedEvent(
                StudioGenerationService.TYPE_QUIZ,
                quiz.getId(),
                userId,
                request.subjectId(),
                resolvedMediaIds,
                requestedCount,
                quotaYearMonth,
                outputLanguage.code()
        ));

        return new QuizDetailResponse(
                quiz.getId(),
                quiz.getSubjectId(),
                quiz.getTitle(),
                quiz.getSourceMediaIds(),
                quiz.getStatus(),
                quiz.getErrorMessage(),
                List.of(),
                List.of(),
                quiz.getCreatedAt(),
                quiz.getUpdatedAt()
        );
    }

    @Transactional(readOnly = true)
    public QuizDetailResponse getQuiz(UUID userId, UUID quizId) {
        Quiz quiz = quizRepository.findByIdAndUserId(quizId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Quiz not found"));

        List<QuizQuestion> questions = quizQuestionRepository.findByQuizIdOrderByQuestionIndexAsc(quiz.getId());
        List<QuizAttempt> attempts = quizAttemptRepository.findByQuizIdAndUserIdOrderByCompletedAtDesc(quiz.getId(), userId);

        StudioCitationHydrator.CitationContext ctx = citationHydrator.loadContext(
                userId,
                questions.stream().map(QuizQuestion::getSourceMediaId).filter(Objects::nonNull).toList(),
                questions.stream().map(QuizQuestion::getSourceBlockId).filter(Objects::nonNull).toList()
        );

        List<QuizQuestionResponse> questionResponses = questions.stream()
                .map(q -> new QuizQuestionResponse(
                        q.getId(),
                        q.getQuestionIndex(),
                        q.getQuestionMarkdown(),
                        q.getOptionsJson(),
                        q.getCorrectOptionIndex(),
                        q.getExplanationMarkdown(),
                        ctx.toCitationResponse(q.getSourceMediaId(), q.getSourceBlockId(), q.getSourcePageNumber())
                ))
                .toList();

        List<QuizAttemptResponse> attemptResponses = attempts.stream()
                .map(StudioService::toQuizAttemptResponse)
                .toList();

        return new QuizDetailResponse(
                quiz.getId(),
                quiz.getSubjectId(),
                quiz.getTitle(),
                quiz.getSourceMediaIds(),
                quiz.getStatus(),
                quiz.getErrorMessage(),
                questionResponses,
                attemptResponses,
                quiz.getCreatedAt(),
                quiz.getUpdatedAt()
        );
    }

    @Transactional
    public QuizAttemptResponse submitQuizAttempt(UUID userId, UUID quizId, SubmitQuizAttemptRequest request) {
        Quiz quiz = quizRepository.findByIdAndUserId(quizId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Quiz not found"));

        if (!STATUS_READY.equals(quiz.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Quiz is not ready for attempts");
        }

        List<QuizQuestion> questions = quizQuestionRepository.findByQuizIdOrderByQuestionIndexAsc(quiz.getId());
        if (questions.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Quiz has no questions");
        }

        Map<UUID, QuizQuestion> questionById = questions.stream()
                .collect(Collectors.toMap(QuizQuestion::getId, Function.identity()));

        Set<UUID> seenQuestionIds = new HashSet<>();
        List<QuizAttemptAnswer> gradedAnswers = new ArrayList<>(request.answers().size());
        int score = 0;

        for (SubmitQuizAttemptRequest.AnswerItem item : request.answers()) {
            if (!seenQuestionIds.add(item.questionId())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Duplicate questionId in submission");
            }
            QuizQuestion question = questionById.get(item.questionId());
            if (question == null) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unknown questionId for this quiz");
            }
            int selected = item.selectedOptionIndex();
            if (selected < 0 || selected > 3) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "selectedOptionIndex must be between 0 and 3");
            }
            boolean isCorrect = (selected == question.getCorrectOptionIndex());
            if (isCorrect) {
                score++;
            }
            gradedAnswers.add(new QuizAttemptAnswer(question.getId(), selected, isCorrect));
        }

        QuizAttempt attempt = quizAttemptRepository.save(QuizAttempt.builder()
                .quizId(quiz.getId())
                .userId(userId)
                .answersJson(gradedAnswers)
                .score(score)
                .totalQuestions(questions.size())
                .build());

        return toQuizAttemptResponse(attempt);
    }

    @Transactional
    public QuizDetailResponse updateQuiz(UUID userId, UUID quizId, UpdateStudioTitleRequest request) {
        if (request == null || request.title() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Title must not be blank");
        }
        Quiz quiz = quizRepository.findByIdAndUserId(quizId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Quiz not found"));
        if (STATUS_GENERATING.equals(quiz.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Cannot rename quiz while generation is in progress");
        }
        String trimmedTitle = request.title().trim();
        if (trimmedTitle.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Title must not be blank");
        }
        if (DANGEROUS_HTML_OR_URI_PATTERN.matcher(trimmedTitle).find()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Title contains disallowed markup");
        }
        quiz.setTitle(trimmedTitle);
        Quiz saved = quizRepository.save(quiz);
        return getQuiz(userId, saved.getId());
    }

    @Transactional
    public void deleteQuiz(UUID userId, UUID quizId) {
        Quiz quiz = quizRepository.findByIdAndUserId(quizId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Quiz not found"));
        if (STATUS_GENERATING.equals(quiz.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Cannot delete quiz while generation is in progress");
        }
        quizRepository.delete(quiz);
    }

    private void assertConcurrentLimit(UUID userId) {
        long activeCount = studyGuideRepository.countByUserIdAndStatus(userId, STATUS_GENERATING)
                + flashcardDeckRepository.countByUserIdAndStatus(userId, STATUS_GENERATING)
                + quizRepository.countByUserIdAndStatus(userId, STATUS_GENERATING);
        if (activeCount >= MAX_CONCURRENT_GENERATING_JOBS) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "At most 2 Study Studio generations can run concurrently. Please wait for one to finish."
            );
        }
    }

    private List<FlashcardItemResponse> hydrateFlashcards(UUID userId, List<Flashcard> cards) {
        if (cards.isEmpty()) {
            return List.of();
        }
        StudioCitationHydrator.CitationContext ctx = citationHydrator.loadContext(
                userId,
                cards.stream().map(Flashcard::getSourceMediaId).filter(Objects::nonNull).toList(),
                cards.stream().map(Flashcard::getSourceBlockId).filter(Objects::nonNull).toList()
        );
        return cards.stream()
                .map(card -> FlashcardReviewService.toResponse(
                        card,
                        ctx.toCitationResponse(
                                card.getSourceMediaId(),
                                card.getSourceBlockId(),
                                card.getSourcePageNumber()
                        )
                ))
                .toList();
    }

    private void validateGuideMarkdown(UUID userId, String markdown) {
        if (DANGEROUS_HTML_OR_URI_PATTERN.matcher(markdown).find()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Study guide contains disallowed HTML or URI scheme");
        }
        if (REF_MD_IMAGE_PATTERN.matcher(markdown).find()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Reference-style Markdown images are not allowed");
        }
        Matcher matcher = INLINE_MD_IMAGE_PATTERN.matcher(markdown);
        Set<UUID> referencedMediaIds = new HashSet<>();
        while (matcher.find()) {
            String rawTarget = matcher.group(1) != null ? matcher.group(1).trim() : "";
            // Strip optional markdown image title suffix `url "title"`
            int spaceIdx = rawTarget.indexOf(' ');
            String urlPart = spaceIdx > 0 ? rawTarget.substring(0, spaceIdx).trim() : rawTarget;
            Matcher urlMatcher = ALLOWED_CROP_URL_PATTERN.matcher(urlPart);
            if (!urlMatcher.matches()) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "Study guide images must reference valid internal cropped figure URLs"
                );
            }
            try {
                referencedMediaIds.add(UUID.fromString(urlMatcher.group(1)));
                UUID.fromString(urlMatcher.group(2));
            } catch (IllegalArgumentException ex) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid image reference UUID");
            }
        }
        if (!referencedMediaIds.isEmpty()) {
            List<Media> owned = mediaRepository.findByIdInAndUserId(referencedMediaIds, userId);
            if (owned.size() != referencedMediaIds.size()) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "Study guide references a media item you do not own"
                );
            }
        }
    }

    private static String resolveInitialTitle(String requestedTitle, String defaultTitle) {
        if (requestedTitle == null || requestedTitle.isBlank()) {
            return defaultTitle;
        }
        String trimmed = requestedTitle.trim();
        return trimmed.length() > 255 ? trimmed.substring(0, 255) : trimmed;
    }

    private static StudyGuideResponse toStudyGuideResponse(StudyGuide guide, List<CitationResponse> citations) {
        return new StudyGuideResponse(
                guide.getId(),
                guide.getSubjectId(),
                guide.getTitle(),
                guide.getContentMarkdown(),
                guide.getSourceMediaIds(),
                citations,
                guide.getStatus(),
                guide.getErrorMessage(),
                guide.getCreatedAt(),
                guide.getUpdatedAt()
        );
    }

    private static QuizAttemptResponse toQuizAttemptResponse(QuizAttempt attempt) {
        return new QuizAttemptResponse(
                attempt.getId(),
                attempt.getQuizId(),
                attempt.getScore(),
                attempt.getTotalQuestions(),
                attempt.getAnswersJson(),
                attempt.getCompletedAt()
        );
    }
}
