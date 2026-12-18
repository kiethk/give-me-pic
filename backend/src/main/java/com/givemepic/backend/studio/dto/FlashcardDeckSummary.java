package com.givemepic.backend.studio.dto;

import java.time.Instant;
import java.util.UUID;

public record FlashcardDeckSummary(
        UUID id,
        UUID subjectId,
        String title,
        String status,
        String errorMessage,
        long cardCount,
        long dueCount,
        Instant updatedAt
) {
}
