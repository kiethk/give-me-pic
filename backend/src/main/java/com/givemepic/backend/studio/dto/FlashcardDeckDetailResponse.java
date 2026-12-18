package com.givemepic.backend.studio.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record FlashcardDeckDetailResponse(
        UUID id,
        UUID subjectId,
        String title,
        List<UUID> sourceMediaIds,
        String status,
        String errorMessage,
        long cardCount,
        long dueCount,
        List<FlashcardItemResponse> cards,
        Instant createdAt,
        Instant updatedAt
) {
}
