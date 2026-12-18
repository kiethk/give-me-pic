package com.givemepic.backend.studio.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record QuizAttemptResponse(
        UUID id,
        UUID quizId,
        int score,
        int totalQuestions,
        List<QuizAttemptAnswer> answers,
        Instant completedAt
) {
}
