package com.givemepic.backend.studio.controller;

import com.givemepic.backend.studio.dto.FlashcardDeckDetailResponse;
import com.givemepic.backend.studio.dto.FlashcardItemResponse;
import com.givemepic.backend.studio.dto.GenerateDeckRequest;
import com.givemepic.backend.studio.dto.GenerateGuideRequest;
import com.givemepic.backend.studio.dto.GenerateQuizRequest;
import com.givemepic.backend.studio.dto.QuizAttemptResponse;
import com.givemepic.backend.studio.dto.QuizDetailResponse;
import com.givemepic.backend.studio.dto.ReviewFlashcardRequest;
import com.givemepic.backend.studio.dto.StudioOverviewResponse;
import com.givemepic.backend.studio.dto.StudyGuideResponse;
import com.givemepic.backend.studio.dto.SubmitQuizAttemptRequest;
import com.givemepic.backend.studio.dto.UpdateStudioTitleRequest;
import com.givemepic.backend.studio.dto.UpdateStudyGuideRequest;
import com.givemepic.backend.studio.service.FlashcardReviewService;
import com.givemepic.backend.studio.service.StudioService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/studio")
@RequiredArgsConstructor
public class StudioController {

    private final StudioService studioService;
    private final FlashcardReviewService flashcardReviewService;

    @GetMapping("/overview")
    public ResponseEntity<StudioOverviewResponse> getOverview(
            @AuthenticationPrincipal UUID userId,
            @RequestParam(required = false) UUID subjectId) {
        return ResponseEntity.ok()
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(studioService.getOverview(userId, subjectId));
    }

    @PostMapping("/guides/generate")
    public ResponseEntity<StudyGuideResponse> generateGuide(
            @AuthenticationPrincipal UUID userId,
            @Valid @RequestBody GenerateGuideRequest request) {
        return ResponseEntity.status(HttpStatus.ACCEPTED)
                .body(studioService.generateGuide(userId, request));
    }

    @GetMapping("/guides/{id}")
    public ResponseEntity<StudyGuideResponse> getGuide(
            @AuthenticationPrincipal UUID userId,
            @PathVariable UUID id) {
        return ResponseEntity.ok()
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(studioService.getGuide(userId, id));
    }

    @PatchMapping("/guides/{id}")
    public ResponseEntity<StudyGuideResponse> updateGuide(
            @AuthenticationPrincipal UUID userId,
            @PathVariable UUID id,
            @Valid @RequestBody UpdateStudyGuideRequest request) {
        return ResponseEntity.ok(studioService.updateGuide(userId, id, request));
    }

    @DeleteMapping("/guides/{id}")
    public ResponseEntity<Void> deleteGuide(
            @AuthenticationPrincipal UUID userId,
            @PathVariable UUID id) {
        studioService.deleteGuide(userId, id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/decks/generate")
    public ResponseEntity<FlashcardDeckDetailResponse> generateDeck(
            @AuthenticationPrincipal UUID userId,
            @Valid @RequestBody GenerateDeckRequest request) {
        return ResponseEntity.status(HttpStatus.ACCEPTED)
                .body(studioService.generateDeck(userId, request));
    }

    @GetMapping("/decks/{id}")
    public ResponseEntity<FlashcardDeckDetailResponse> getDeck(
            @AuthenticationPrincipal UUID userId,
            @PathVariable UUID id) {
        return ResponseEntity.ok()
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(studioService.getDeck(userId, id));
    }

    @GetMapping("/flashcards/due")
    public ResponseEntity<List<FlashcardItemResponse>> getDueFlashcards(
            @AuthenticationPrincipal UUID userId,
            @RequestParam(required = false) UUID subjectId) {
        return ResponseEntity.ok()
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(studioService.getDueFlashcards(userId, subjectId));
    }

    @PostMapping("/flashcards/{cardId}/review")
    public ResponseEntity<FlashcardItemResponse> reviewFlashcard(
            @AuthenticationPrincipal UUID userId,
            @PathVariable UUID cardId,
            @Valid @RequestBody ReviewFlashcardRequest request) {
        return ResponseEntity.ok(flashcardReviewService.review(userId, cardId, request.rating()));
    }

    @PatchMapping("/decks/{id}")
    public ResponseEntity<FlashcardDeckDetailResponse> updateDeck(
            @AuthenticationPrincipal UUID userId,
            @PathVariable UUID id,
            @Valid @RequestBody UpdateStudioTitleRequest request) {
        return ResponseEntity.ok(studioService.updateDeck(userId, id, request));
    }

    @DeleteMapping("/decks/{id}")
    public ResponseEntity<Void> deleteDeck(
            @AuthenticationPrincipal UUID userId,
            @PathVariable UUID id) {
        studioService.deleteDeck(userId, id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/quizzes/generate")
    public ResponseEntity<QuizDetailResponse> generateQuiz(
            @AuthenticationPrincipal UUID userId,
            @Valid @RequestBody GenerateQuizRequest request) {
        return ResponseEntity.status(HttpStatus.ACCEPTED)
                .body(studioService.generateQuiz(userId, request));
    }

    @GetMapping("/quizzes/{id}")
    public ResponseEntity<QuizDetailResponse> getQuiz(
            @AuthenticationPrincipal UUID userId,
            @PathVariable UUID id) {
        return ResponseEntity.ok()
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(studioService.getQuiz(userId, id));
    }

    @PostMapping("/quizzes/{id}/attempts")
    public ResponseEntity<QuizAttemptResponse> submitQuizAttempt(
            @AuthenticationPrincipal UUID userId,
            @PathVariable UUID id,
            @Valid @RequestBody SubmitQuizAttemptRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(studioService.submitQuizAttempt(userId, id, request));
    }

    @PatchMapping("/quizzes/{id}")
    public ResponseEntity<QuizDetailResponse> updateQuiz(
            @AuthenticationPrincipal UUID userId,
            @PathVariable UUID id,
            @Valid @RequestBody UpdateStudioTitleRequest request) {
        return ResponseEntity.ok(studioService.updateQuiz(userId, id, request));
    }

    @DeleteMapping("/quizzes/{id}")
    public ResponseEntity<Void> deleteQuiz(
            @AuthenticationPrincipal UUID userId,
            @PathVariable UUID id) {
        studioService.deleteQuiz(userId, id);
        return ResponseEntity.noContent().build();
    }
}
