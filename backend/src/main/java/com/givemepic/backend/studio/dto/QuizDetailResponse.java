package com.givemepic.backend.studio.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record QuizDetailResponse(
        UUID id,
        UUID subjectId,
        String title,
        List<UUID> sourceMediaIds,
        String status,
        String errorMessage,
        List<QuizQuestionResponse> questions,
        List<QuizAttemptResponse> attempts,
        Instant createdAt,
        Instant updatedAt
) {
}
