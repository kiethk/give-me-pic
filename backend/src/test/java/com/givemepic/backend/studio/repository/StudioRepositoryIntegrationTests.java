package com.givemepic.backend.studio.repository;

import com.givemepic.backend.auth.entity.User;
import com.givemepic.backend.auth.repository.UserRepository;
import com.givemepic.backend.billing.service.BillingPlan;
import com.givemepic.backend.studio.dto.FlashcardDeckSummary;
import com.givemepic.backend.studio.dto.QuizAttemptAnswer;
import com.givemepic.backend.studio.dto.StoredCitationRef;
import com.givemepic.backend.studio.dto.StudyGuideSummary;
import com.givemepic.backend.studio.entity.Flashcard;
import com.givemepic.backend.studio.entity.FlashcardDeck;
import com.givemepic.backend.studio.entity.Quiz;
import com.givemepic.backend.studio.entity.QuizAttempt;
import com.givemepic.backend.studio.entity.QuizQuestion;
import com.givemepic.backend.studio.entity.StudyGuide;
import com.givemepic.backend.subject.entity.Subject;
import com.givemepic.backend.subject.repository.SubjectRepository;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
class StudioRepositoryIntegrationTests {

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private SubjectRepository subjectRepository;

    @Autowired
    private StudyGuideRepository studyGuideRepository;

    @Autowired
    private FlashcardDeckRepository flashcardDeckRepository;

    @Autowired
    private FlashcardRepository flashcardRepository;

    @Autowired
    private QuizRepository quizRepository;

    @Autowired
    private QuizQuestionRepository quizQuestionRepository;

    @Autowired
    private QuizAttemptRepository quizAttemptRepository;

    @Autowired
    private EntityManager entityManager;

    private final List<UUID> createdUserIds = new ArrayList<>();

    @AfterEach
    void tearDown() {
        if (!createdUserIds.isEmpty()) {
            userRepository.deleteAllById(createdUserIds);
            createdUserIds.clear();
        }
    }

    @Test
    @Transactional
    void jsonbColumnsAndOverviewQueriesRoundTripCleanlyOnPostgres() {
        User user = createUser();
        Subject subject = subjectRepository.save(Subject.builder()
                .userId(user.getId())
                .name("Calculus")
                .build());

        UUID mediaId = UUID.randomUUID();
        UUID blockId = UUID.randomUUID();
        StoredCitationRef citationRef = new StoredCitationRef(mediaId, blockId, 3, "pdf", "lecture3.pdf");

        StudyGuide guide = studyGuideRepository.save(StudyGuide.builder()
                .userId(user.getId())
                .subjectId(subject.getId())
                .title("Derivatives Guide")
                .contentMarkdown("# Derivatives")
                .sourceMediaIds(List.of(mediaId))
                .citationsJson(List.of(citationRef))
                .quotaYearMonth("2026-12")
                .status("ready")
                .build());

        FlashcardDeck deck = flashcardDeckRepository.save(FlashcardDeck.builder()
                .userId(user.getId())
                .subjectId(subject.getId())
                .title("Derivatives Deck")
                .sourceMediaIds(List.of(mediaId))
                .quotaYearMonth("2026-12")
                .status("ready")
                .build());

        Instant now = Instant.now();
        flashcardRepository.saveAll(List.of(
                Flashcard.builder()
                        .deckId(deck.getId())
                        .userId(user.getId())
                        .cardIndex(0)
                        .frontMarkdown("Power rule?")
                        .backMarkdown("$nx^{n-1}$")
                        .easeFactor(2.5d)
                        .nextReviewAt(now.minus(5, ChronoUnit.MINUTES))
                        .build(),
                Flashcard.builder()
                        .deckId(deck.getId())
                        .userId(user.getId())
                        .cardIndex(1)
                        .frontMarkdown("Chain rule?")
                        .backMarkdown("$f'(g(x))g'(x)$")
                        .easeFactor(2.6d)
                        .nextReviewAt(now.plus(2, ChronoUnit.DAYS))
                        .build()
        ));

        Quiz quiz = quizRepository.save(Quiz.builder()
                .userId(user.getId())
                .subjectId(subject.getId())
                .title("Derivatives Quiz")
                .sourceMediaIds(List.of(mediaId))
                .quotaYearMonth("2026-12")
                .status("ready")
                .build());

        QuizQuestion question = quizQuestionRepository.save(QuizQuestion.builder()
                .quizId(quiz.getId())
                .questionIndex(0)
                .questionMarkdown("Derivative of $x^2$?")
                .optionsJson(List.of("$2x$", "$x$", "$x^2$", "$2$"))
                .correctOptionIndex(0)
                .explanationMarkdown("Apply the power rule.")
                .build());

        QuizAttempt attempt = quizAttemptRepository.save(QuizAttempt.builder()
                .quizId(quiz.getId())
                .userId(user.getId())
                .answersJson(List.of(new QuizAttemptAnswer(question.getId(), 0, true)))
                .score(1)
                .totalQuestions(1)
                .build());

        entityManager.flush();
        entityManager.clear();

        StudyGuide reloadedGuide = studyGuideRepository.findById(guide.getId()).orElseThrow();
        assertThat(reloadedGuide.getSourceMediaIds()).containsExactly(mediaId);
        assertThat(reloadedGuide.getCitationsJson()).containsExactly(citationRef);

        List<Flashcard> reloadedCards = flashcardRepository.findByDeckIdOrderByCardIndexAsc(deck.getId());
        assertThat(reloadedCards).hasSize(2);
        assertThat(reloadedCards.get(0).getEaseFactor()).isEqualTo(2.5d);

        QuizQuestion reloadedQuestion = quizQuestionRepository.findByQuizIdOrderByQuestionIndexAsc(quiz.getId()).get(0);
        assertThat(reloadedQuestion.getOptionsJson()).containsExactly("$2x$", "$x$", "$x^2$", "$2$");

        QuizAttempt reloadedAttempt = quizAttemptRepository.findById(attempt.getId()).orElseThrow();
        assertThat(reloadedAttempt.getAnswersJson()).containsExactly(new QuizAttemptAnswer(question.getId(), 0, true));

        List<StudyGuideSummary> guideSummaries = studyGuideRepository.findOverviewByUserId(user.getId());
        assertThat(guideSummaries).hasSize(1);
        assertThat(guideSummaries.get(0).id()).isEqualTo(guide.getId());

        List<FlashcardDeckSummary> deckSummaries = flashcardDeckRepository.findOverviewByUserId(user.getId(), Instant.now());
        assertThat(deckSummaries).hasSize(1);
        assertThat(deckSummaries.get(0).cardCount()).isEqualTo(2L);
        assertThat(deckSummaries.get(0).dueCount()).isEqualTo(1L);

        List<QuizRepository.QuizOverviewRow> quizSummaries = quizRepository.findOverviewByUserId(user.getId());
        assertThat(quizSummaries).hasSize(1);
        assertThat(quizSummaries.get(0).getQuestionCount()).isEqualTo(1L);
        assertThat(quizSummaries.get(0).getLastScore()).isEqualTo(1);
        assertThat(quizSummaries.get(0).getLastTotal()).isEqualTo(1);
        assertThat(quizSummaries.get(0).getUpdatedAt()).isNotNull();
    }

    private User createUser() {
        User saved = userRepository.save(User.builder()
                .email("studio-repo-" + UUID.randomUUID() + "@example.com")
                .passwordHash("hashed-password")
                .displayName("Studio Repo Test User")
                .subscriptionTier("free")
                .storageQuotaBytes(BillingPlan.FREE_STORAGE_QUOTA_BYTES)
                .storageUsedBytes(0L)
                .build());
        createdUserIds.add(saved.getId());
        return saved;
    }
}
