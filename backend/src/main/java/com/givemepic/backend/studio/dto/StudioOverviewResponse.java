package com.givemepic.backend.studio.dto;

import java.util.List;

public record StudioOverviewResponse(
        long dueFlashcardsCount,
        List<StudyGuideSummary> guides,
        List<FlashcardDeckSummary> decks,
        List<QuizSummary> quizzes
) {
}
