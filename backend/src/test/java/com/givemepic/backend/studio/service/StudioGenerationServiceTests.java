package com.givemepic.backend.studio.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.givemepic.backend.billing.service.QuotaService;
import com.givemepic.backend.media.service.LlmProvider;
import com.givemepic.backend.studio.dto.StoredCitationRef;
import com.givemepic.backend.studio.entity.Flashcard;
import com.givemepic.backend.studio.entity.FlashcardDeck;
import com.givemepic.backend.studio.entity.Quiz;
import com.givemepic.backend.studio.entity.QuizQuestion;
import com.givemepic.backend.studio.entity.StudyGuide;
import com.givemepic.backend.studio.event.StudioGenerationRequestedEvent;
import com.givemepic.backend.studio.repository.FlashcardDeckRepository;
import com.givemepic.backend.studio.repository.FlashcardRepository;
import com.givemepic.backend.studio.repository.QuizQuestionRepository;
import com.givemepic.backend.studio.repository.QuizRepository;
import com.givemepic.backend.studio.repository.StudyGuideRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.core.task.TaskRejectedException;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.Executor;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class StudioGenerationServiceTests {

    @Mock
    private StudioContextBuilder contextBuilder;

    @Mock
    private LlmProvider llmProvider;

    @Mock
    private StudyGuideRepository studyGuideRepository;

    @Mock
    private FlashcardDeckRepository flashcardDeckRepository;

    @Mock
    private FlashcardRepository flashcardRepository;

    @Mock
    private QuizRepository quizRepository;

    @Mock
    private QuizQuestionRepository quizQuestionRepository;

    @Mock
    private QuotaService quotaService;

    @Mock
    private Executor studioTaskExecutor;

    @Mock
    private TransactionTemplate transactionTemplate;

    private StudioStateService stateService;
    private StudioGenerationService generationService;

    private final UUID userId = UUID.randomUUID();
    private final UUID subjectId = UUID.randomUUID();
    private final UUID mediaId = UUID.randomUUID();
    private final UUID textBlockId = UUID.randomUUID();
    private final UUID figBlockId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        lenient().doAnswer(inv -> {
            inv.getArgument(0, TransactionCallback.class).doInTransaction(null);
            return null;
        }).when(transactionTemplate).execute(any());

        stateService = new StudioStateService(
                studyGuideRepository,
                flashcardDeckRepository,
                flashcardRepository,
                quizRepository,
                quizQuestionRepository,
                quotaService,
                transactionTemplate
        );

        generationService = new StudioGenerationService(
                contextBuilder,
                llmProvider,
                stateService,
                studioTaskExecutor,
                new ObjectMapper()
        );
    }

    private StudioContextBuilder.StudioPromptContext sampleContext() {
        Map<String, StudioContextBuilder.OwnedBlockRef> refMap = new LinkedHashMap<>();
        refMap.put("B1", new StudioContextBuilder.OwnedBlockRef(
                mediaId, textBlockId, "notes.pdf", "pdf", 1, "text", null, List.of(0.1, 0.1, 0.8, 0.2)));
        refMap.put("B2", new StudioContextBuilder.OwnedBlockRef(
                mediaId, figBlockId, "notes.pdf", "pdf", 2, "figure", userId + "/crops/" + figBlockId + ".png", List.of(0.1, 0.3, 0.7, 0.6)));
        return new StudioContextBuilder.StudioPromptContext(
                "<document_content ref=\"B1\">Newton's law</document_content>",
                refMap,
                List.of(mediaId)
        );
    }

    @Test
    void guideGenerationEmbedsOnlyOwnedFigureCropsAndDropsHallucinatedRefs() {
        UUID guideId = UUID.randomUUID();
        when(contextBuilder.build(userId, subjectId, List.of(mediaId))).thenReturn(sampleContext());

        String llmResponse = """
                ```json
                {
                  "title": "Newton Mechanics",
                  "sections": [
                    {
                      "heading": "Second Law",
                      "bodyMarkdown": "Force equals mass times acceleration ![evil](https://evil.com/x.png) and ![ref][img1].",
                      "embeddedFigureRefs": ["B2", "B1", "B999"],
                      "sourceRefs": ["B1", "B999"]
                    }
                  ]
                }
                ```
                """;
        when(llmProvider.generateJson(anyString())).thenReturn(llmResponse);

        StudyGuide guide = StudyGuide.builder()
                .id(guideId)
                .userId(userId)
                .subjectId(subjectId)
                .title("Generating...")
                .quotaYearMonth("2026-12")
                .status("generating")
                .build();
        when(studyGuideRepository.findById(guideId)).thenReturn(Optional.of(guide));

        generationService.processGeneration(new StudioGenerationRequestedEvent(
                StudioGenerationService.TYPE_GUIDE, guideId, userId, subjectId, List.of(mediaId), 0, "2026-12", "auto"));

        verify(studyGuideRepository).save(guide);
        assertThat(guide.getStatus()).isEqualTo("ready");
        assertThat(guide.getTitle()).isEqualTo("Newton Mechanics");
        assertThat(guide.getContentMarkdown())
                .contains("/api/media/" + mediaId + "/blocks/" + figBlockId + "/crop")
                .doesNotContain("https://evil.com")
                .doesNotContain("![evil]")
                .doesNotContain("![ref]")
                .doesNotContain(textBlockId.toString());
        assertThat(guide.getCitationsJson())
                .extracting(StoredCitationRef::blockId)
                .containsExactlyInAnyOrder(textBlockId, figBlockId);
    }

    @Test
    @SuppressWarnings("unchecked")
    void deckAndQuizGenerationPersistValidatedCardsAndQuestions() {
        UUID deckId = UUID.randomUUID();
        UUID quizId = UUID.randomUUID();
        when(contextBuilder.build(userId, subjectId, List.of(mediaId))).thenReturn(sampleContext());

        FlashcardDeck deck = FlashcardDeck.builder()
                .id(deckId).userId(userId).subjectId(subjectId).title("Pending").quotaYearMonth("2026-12").status("generating").build();
        when(flashcardDeckRepository.findById(deckId)).thenReturn(Optional.of(deck));

        when(llmProvider.generateJson(anyString())).thenReturn("""
                {
                  "title": "Mechanics Deck",
                  "cards": [
                    { "frontMarkdown": "What is $F$?", "backMarkdown": "$ma$ ![bad](https://x.test/a.png)", "sourceRef": "B1" },
                    { "frontMarkdown": "Diagram?", "backMarkdown": "Free body", "sourceRef": "B999" }
                  ]
                }
                """);

        generationService.processGeneration(new StudioGenerationRequestedEvent(
                StudioGenerationService.TYPE_DECK, deckId, userId, subjectId, List.of(mediaId), 10, "2026-12", "auto"));

        ArgumentCaptor<List<Flashcard>> cardsCaptor = ArgumentCaptor.forClass(List.class);
        verify(flashcardRepository).saveAll(cardsCaptor.capture());
        List<Flashcard> savedCards = cardsCaptor.getValue();
        assertThat(savedCards).hasSize(2);
        assertThat(savedCards.get(0).getId()).isNull();
        assertThat(savedCards.get(0).getSourceBlockId()).isEqualTo(textBlockId);
        assertThat(savedCards.get(0).getBackMarkdown()).doesNotContain("https://x.test");
        assertThat(savedCards.get(1).getSourceBlockId()).isNull();
        assertThat(deck.getStatus()).isEqualTo("ready");

        Quiz quiz = Quiz.builder()
                .id(quizId).userId(userId).subjectId(subjectId).title("Pending").quotaYearMonth("2026-12").status("generating").build();
        when(quizRepository.findById(quizId)).thenReturn(Optional.of(quiz));

        when(llmProvider.generateJson(anyString())).thenReturn("""
                {
                  "title": "Mechanics Quiz",
                  "questions": [
                    {
                      "questionMarkdown": "Invalid options count?",
                      "options": ["Only A", "Only B"],
                      "correctOptionIndex": 0,
                      "explanationMarkdown": "Should be skipped",
                      "sourceRef": "B1"
                    },
                    {
                      "questionMarkdown": "Invalid correct index?",
                      "options": ["A", "B", "C", "D"],
                      "correctOptionIndex": 7,
                      "explanationMarkdown": "Should be skipped",
                      "sourceRef": "B1"
                    },
                    {
                      "questionMarkdown": "Formula for force?",
                      "options": ["$ma$", "$mv$", "$m/a$", "$a/m$"],
                      "correctOptionIndex": 0,
                      "explanationMarkdown": "Newton's second law.",
                      "sourceRef": "B1"
                    },
                    {
                      "questionMarkdown": "Unit of force?",
                      "options": ["Joule", "Newton", "Watt", "Pascal"],
                      "correctOptionIndex": 1,
                      "explanationMarkdown": "SI unit is Newton.",
                      "sourceRef": "B2"
                    }
                  ]
                }
                """);

        generationService.processGeneration(new StudioGenerationRequestedEvent(
                StudioGenerationService.TYPE_QUIZ, quizId, userId, subjectId, List.of(mediaId), 10, "2026-12", "auto"));

        ArgumentCaptor<List<QuizQuestion>> questionsCaptor = ArgumentCaptor.forClass(List.class);
        verify(quizQuestionRepository).saveAll(questionsCaptor.capture());
        List<QuizQuestion> savedQuestions = questionsCaptor.getValue();
        assertThat(savedQuestions).hasSize(2);
        assertThat(savedQuestions.get(0).getId()).isNull();
        assertThat(savedQuestions.get(0).getQuestionIndex()).isEqualTo(0);
        assertThat(savedQuestions.get(0).getSourceBlockId()).isEqualTo(textBlockId);
        assertThat(savedQuestions.get(1).getQuestionIndex()).isEqualTo(1);
        assertThat(savedQuestions.get(1).getSourceBlockId()).isEqualTo(figBlockId);
        assertThat(quiz.getStatus()).isEqualTo("ready");
    }

    @Test
    void generationFailureMarksFailedSanitizesErrorAndRefundsQuotaOnce() {
        UUID guideId = UUID.randomUUID();
        when(contextBuilder.build(userId, subjectId, List.of(mediaId))).thenReturn(sampleContext());
        when(llmProvider.generateJson(anyString())).thenThrow(new RuntimeException("upstream http://internal-proxy:8080 503 error"));

        StudyGuide guide = StudyGuide.builder()
                .id(guideId)
                .userId(userId)
                .subjectId(subjectId)
                .title("Pending")
                .quotaYearMonth("2026-12")
                .status("generating")
                .build();
        when(studyGuideRepository.findById(guideId)).thenReturn(Optional.of(guide));
        when(studyGuideRepository.markFailedIfGenerating(eq(guideId), anyString()))
                .thenReturn(1)
                .thenReturn(0);

        generationService.processGeneration(new StudioGenerationRequestedEvent(
                StudioGenerationService.TYPE_GUIDE, guideId, userId, subjectId, List.of(mediaId), 0, "2026-12", "auto"));

        // Second concurrent failure transition affects 0 rows -> must NOT trigger another refund
        stateService.markFailedAndRefund(StudioGenerationService.TYPE_GUIDE, guideId, userId, "Duplicate failure");

        ArgumentCaptor<String> errorCaptor = ArgumentCaptor.forClass(String.class);
        verify(studyGuideRepository, times(2)).markFailedIfGenerating(eq(guideId), errorCaptor.capture());
        assertThat(errorCaptor.getAllValues().get(0)).doesNotContain("http://internal-proxy");
        verify(quotaService, times(1)).refundStudioGenerationQuota(userId, "2026-12");
    }

    @Test
    void taskRejectedExceptionMarksFailedAndRefundsImmediately() {
        UUID deckId = UUID.randomUUID();
        FlashcardDeck deck = FlashcardDeck.builder()
                .id(deckId)
                .userId(userId)
                .subjectId(subjectId)
                .title("Pending")
                .quotaYearMonth("2026-12")
                .status("generating")
                .build();
        when(flashcardDeckRepository.findById(deckId)).thenReturn(Optional.of(deck));
        when(flashcardDeckRepository.markFailedIfGenerating(eq(deckId), anyString())).thenReturn(1);
        doAnswer(inv -> {
            throw new TaskRejectedException("Queue full");
        }).when(studioTaskExecutor).execute(any());

        generationService.onGenerationRequested(new StudioGenerationRequestedEvent(
                StudioGenerationService.TYPE_DECK, deckId, userId, subjectId, List.of(mediaId), 10, "2026-12", "auto"));

        verify(quotaService, times(1)).refundStudioGenerationQuota(userId, "2026-12");
    }

    @Test
    void promptBuildersRespectOutputLanguageAllowlist() {
        when(contextBuilder.build(userId, subjectId, List.of(mediaId))).thenReturn(sampleContext());

        UUID guideAutoId = UUID.randomUUID();
        UUID guideViId = UUID.randomUUID();
        UUID deckJaId = UUID.randomUUID();
        UUID quizKoId = UUID.randomUUID();

        when(studyGuideRepository.findById(guideAutoId)).thenReturn(Optional.of(StudyGuide.builder()
                .id(guideAutoId).userId(userId).subjectId(subjectId).title("Pending").quotaYearMonth("2026-12").status("generating").build()));
        when(studyGuideRepository.findById(guideViId)).thenReturn(Optional.of(StudyGuide.builder()
                .id(guideViId).userId(userId).subjectId(subjectId).title("Pending").quotaYearMonth("2026-12").status("generating").build()));
        when(flashcardDeckRepository.findById(deckJaId)).thenReturn(Optional.of(FlashcardDeck.builder()
                .id(deckJaId).userId(userId).subjectId(subjectId).title("Pending").quotaYearMonth("2026-12").status("generating").build()));
        when(quizRepository.findById(quizKoId)).thenReturn(Optional.of(Quiz.builder()
                .id(quizKoId).userId(userId).subjectId(subjectId).title("Pending").quotaYearMonth("2026-12").status("generating").build()));

        String guideJson = """
                {
                  "title": "Guide",
                  "sections": [{ "heading": "H", "bodyMarkdown": "Body", "embeddedFigureRefs": [], "sourceRefs": ["B1"] }]
                }
                """;
        String deckJson = """
                {
                  "title": "Deck",
                  "cards": [{ "frontMarkdown": "Q", "backMarkdown": "A", "sourceRef": "B1" }]
                }
                """;
        String quizJson = """
                {
                  "title": "Quiz",
                  "questions": [{ "questionMarkdown": "Q", "options": ["A", "B", "C", "D"], "correctOptionIndex": 0, "explanationMarkdown": "E", "sourceRef": "B1" }]
                }
                """;
        when(llmProvider.generateJson(anyString())).thenReturn(guideJson, guideJson, deckJson, quizJson);

        generationService.processGeneration(new StudioGenerationRequestedEvent(
                StudioGenerationService.TYPE_GUIDE, guideAutoId, userId, subjectId, List.of(mediaId), 0, "2026-12", "auto"));
        generationService.processGeneration(new StudioGenerationRequestedEvent(
                StudioGenerationService.TYPE_GUIDE, guideViId, userId, subjectId, List.of(mediaId), 0, "2026-12", "vi"));
        generationService.processGeneration(new StudioGenerationRequestedEvent(
                StudioGenerationService.TYPE_DECK, deckJaId, userId, subjectId, List.of(mediaId), 10, "2026-12", "ja"));
        generationService.processGeneration(new StudioGenerationRequestedEvent(
                StudioGenerationService.TYPE_QUIZ, quizKoId, userId, subjectId, List.of(mediaId), 10, "2026-12", "ko"));

        ArgumentCaptor<String> promptCaptor = ArgumentCaptor.forClass(String.class);
        verify(llmProvider, times(4)).generateJson(promptCaptor.capture());
        List<String> prompts = promptCaptor.getAllValues();

        assertThat(prompts.get(0)).contains("Write in the same language as the student's study notes");
        assertThat(prompts.get(1)).contains("in Vietnamese, even if the source study notes are in another language");
        assertThat(prompts.get(2)).contains("in Japanese, even if the source study notes are in another language");
        assertThat(prompts.get(3)).contains("in Korean, even if the source study notes are in another language");
    }

    @Test
    @SuppressWarnings("unchecked")
    void quizEmptyExplanationFallbackUsesVietnameseWhenOutputLanguageIsVi() {
        UUID quizId = UUID.randomUUID();
        when(contextBuilder.build(userId, subjectId, List.of(mediaId))).thenReturn(sampleContext());

        Quiz quiz = Quiz.builder()
                .id(quizId).userId(userId).subjectId(subjectId).title("Pending").quotaYearMonth("2026-12").status("generating").build();
        when(quizRepository.findById(quizId)).thenReturn(Optional.of(quiz));

        when(llmProvider.generateJson(anyString())).thenReturn("""
                {
                  "title": "Mechanics Quiz",
                  "questions": [
                    {
                      "questionMarkdown": "Định luật Newton 2?",
                      "options": ["F = ma", "F = mv", "F = m/a", "F = a/m"],
                      "correctOptionIndex": 0,
                      "explanationMarkdown": "",
                      "sourceRef": "B1"
                    }
                  ]
                }
                """);

        generationService.processGeneration(new StudioGenerationRequestedEvent(
                StudioGenerationService.TYPE_QUIZ, quizId, userId, subjectId, List.of(mediaId), 10, "2026-12", "vi"));

        ArgumentCaptor<List<QuizQuestion>> questionsCaptor = ArgumentCaptor.forClass(List.class);
        verify(quizQuestionRepository).saveAll(questionsCaptor.capture());
        assertThat(questionsCaptor.getValue())
                .hasSize(1)
                .extracting(QuizQuestion::getExplanationMarkdown)
                .containsExactly("Xem lại tài liệu nguồn để biết thêm chi tiết.");
    }
}
