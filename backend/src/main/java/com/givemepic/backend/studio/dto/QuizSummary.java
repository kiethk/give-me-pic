package com.givemepic.backend.studio.dto;

import java.time.Instant;
import java.util.UUID;

public record QuizSummary(
        UUID id,
        UUID subjectId,
        String title,
        String status,
        String errorMessage,
        long questionCount,
        Integer lastScore,
        Integer lastTotal,
        Instant updatedAt
) {
}
