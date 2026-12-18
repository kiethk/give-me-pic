package com.givemepic.backend.studio.service;

import com.givemepic.backend.billing.service.QuotaService;
import com.givemepic.backend.studio.dto.StoredCitationRef;
import com.givemepic.backend.studio.entity.Flashcard;
import com.givemepic.backend.studio.entity.FlashcardDeck;
import com.givemepic.backend.studio.entity.Quiz;
import com.givemepic.backend.studio.entity.QuizQuestion;
import com.givemepic.backend.studio.entity.StudyGuide;
import com.givemepic.backend.studio.repository.FlashcardDeckRepository;
import com.givemepic.backend.studio.repository.FlashcardRepository;
import com.givemepic.backend.studio.repository.QuizQuestionRepository;
import com.givemepic.backend.studio.repository.QuizRepository;
import com.givemepic.backend.studio.repository.StudyGuideRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
@Slf4j
@RequiredArgsConstructor
public class StudioStateService {

    private static final Duration STALE_GENERATION_AGE = Duration.ofMinutes(10);
    private static final String DEFAULT_ERROR_MESSAGE = "Study generation failed. Please try again.";
    private static final String TIMEOUT_ERROR_MESSAGE = "Study generation timed out. Please try again.";

    private final StudyGuideRepository studyGuideRepository;
    private final FlashcardDeckRepository flashcardDeckRepository;
    private final FlashcardRepository flashcardRepository;
    private final QuizRepository quizRepository;
    private final QuizQuestionRepository quizQuestionRepository;
    private final QuotaService quotaService;
    private final TransactionTemplate transactionTemplate;

    @Transactional(timeout = 15)
    public void persistGuideReady(
            UUID guideId,
            String title,
            String contentMarkdown,
            List<StoredCitationRef> citations) {
        StudyGuide guide = studyGuideRepository.findById(guideId).orElse(null);
        if (guide == null || !"generating".equals(guide.getStatus())) {
            return;
        }
        if (title != null && !title.isBlank()) {
            guide.setTitle(truncateTitle(title));
        }
        guide.setContentMarkdown(contentMarkdown != null ? contentMarkdown : "");
        guide.setCitationsJson(citations != null ? citations : List.of());
        guide.setStatus("ready");
        guide.setErrorMessage(null);
        studyGuideRepository.save(guide);
    }

    @Transactional(timeout = 15)
    public void persistDeckReady(UUID deckId, String title, List<Flashcard> cards) {
        FlashcardDeck deck = flashcardDeckRepository.findById(deckId).orElse(null);
        if (deck == null || !"generating".equals(deck.getStatus())) {
            return;
        }
        if (title != null && !title.isBlank()) {
            deck.setTitle(truncateTitle(title));
        }
        deck.setStatus("ready");
        deck.setErrorMessage(null);
        flashcardDeckRepository.save(deck);
        if (cards != null && !cards.isEmpty()) {
            flashcardRepository.saveAll(cards);
        }
    }

    @Transactional(timeout = 15)
    public void persistQuizReady(UUID quizId, String title, List<QuizQuestion> questions) {
        Quiz quiz = quizRepository.findById(quizId).orElse(null);
        if (quiz == null || !"generating".equals(quiz.getStatus())) {
            return;
        }
        if (title != null && !title.isBlank()) {
            quiz.setTitle(truncateTitle(title));
        }
        quiz.setStatus("ready");
        quiz.setErrorMessage(null);
        quizRepository.save(quiz);
        if (questions != null && !questions.isEmpty()) {
            quizQuestionRepository.saveAll(questions);
        }
    }

    @Transactional(timeout = 15)
    public void markFailedAndRefund(String artifactType, UUID artifactId, UUID userId, String sanitizedError) {
        markFailedAndRefundInternal(artifactType, artifactId, userId, sanitizedError);
    }

    @EventListener(ApplicationReadyEvent.class)
    public void recoverStaleGeneratingJobsOnStartup() {
        recoverStaleGeneratingJobs();
    }

    @Scheduled(fixedDelay = 120_000)
    public void recoverStaleGeneratingJobs() {
        Instant cutoff = Instant.now().minus(STALE_GENERATION_AGE);

        List<StudyGuide> staleGuides = studyGuideRepository.findByStatusAndUpdatedAtBefore("generating", cutoff);
        for (StudyGuide guide : staleGuides) {
            transactionTemplate.execute(status -> {
                markFailedAndRefundInternal(
                        StudioGenerationService.TYPE_GUIDE,
                        guide.getId(),
                        guide.getUserId(),
                        TIMEOUT_ERROR_MESSAGE
                );
                return null;
            });
        }

        List<FlashcardDeck> staleDecks = flashcardDeckRepository.findByStatusAndUpdatedAtBefore("generating", cutoff);
        for (FlashcardDeck deck : staleDecks) {
            transactionTemplate.execute(status -> {
                markFailedAndRefundInternal(
                        StudioGenerationService.TYPE_DECK,
                        deck.getId(),
                        deck.getUserId(),
                        TIMEOUT_ERROR_MESSAGE
                );
                return null;
            });
        }

        List<Quiz> staleQuizzes = quizRepository.findByStatusAndUpdatedAtBefore("generating", cutoff);
        for (Quiz quiz : staleQuizzes) {
            transactionTemplate.execute(status -> {
                markFailedAndRefundInternal(
                        StudioGenerationService.TYPE_QUIZ,
                        quiz.getId(),
                        quiz.getUserId(),
                        TIMEOUT_ERROR_MESSAGE
                );
                return null;
            });
        }
    }

    private void markFailedAndRefundInternal(String artifactType, UUID artifactId, UUID userId, String rawError) {
        String safeError = sanitizeErrorMessage(rawError);
        switch (artifactType) {
            case StudioGenerationService.TYPE_GUIDE -> {
                String yearMonth = studyGuideRepository.findById(artifactId)
                        .map(StudyGuide::getQuotaYearMonth)
                        .orElse(null);
                if (yearMonth != null && studyGuideRepository.markFailedIfGenerating(artifactId, safeError) == 1) {
                    quotaService.refundStudioGenerationQuota(userId, yearMonth);
                }
            }
            case StudioGenerationService.TYPE_DECK -> {
                String yearMonth = flashcardDeckRepository.findById(artifactId)
                        .map(FlashcardDeck::getQuotaYearMonth)
                        .orElse(null);
                if (yearMonth != null && flashcardDeckRepository.markFailedIfGenerating(artifactId, safeError) == 1) {
                    quotaService.refundStudioGenerationQuota(userId, yearMonth);
                }
            }
            case StudioGenerationService.TYPE_QUIZ -> {
                String yearMonth = quizRepository.findById(artifactId)
                        .map(Quiz::getQuotaYearMonth)
                        .orElse(null);
                if (yearMonth != null && quizRepository.markFailedIfGenerating(artifactId, safeError) == 1) {
                    quotaService.refundStudioGenerationQuota(userId, yearMonth);
                }
            }
            default -> log.warn("Unknown Studio artifactType {} for failure recovery {}", artifactType, artifactId);
        }
    }

    static String sanitizeErrorMessage(String rawError) {
        if (rawError == null || rawError.isBlank()) {
            return DEFAULT_ERROR_MESSAGE;
        }
        String cleaned = rawError
                .replaceAll("https?://\\S+", "[redacted-url]")
                .replaceAll("[\\r\\n]+", " ")
                .trim();
        if (cleaned.isEmpty()) {
            return DEFAULT_ERROR_MESSAGE;
        }
        return cleaned.length() > 300 ? cleaned.substring(0, 300) : cleaned;
    }

    private static String truncateTitle(String title) {
        String trimmed = title.trim();
        return trimmed.length() > 255 ? trimmed.substring(0, 255) : trimmed;
    }
}
