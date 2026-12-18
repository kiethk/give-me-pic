package com.givemepic.backend.studio.dto;

import com.givemepic.backend.chat.dto.CitationResponse;

import java.time.Instant;
import java.util.UUID;

public record FlashcardItemResponse(
        UUID id,
        UUID deckId,
        int cardIndex,
        String frontMarkdown,
        String backMarkdown,
        double easeFactor,
        int intervalDays,
        int repetitions,
        Instant nextReviewAt,
        Instant lastReviewedAt,
        CitationResponse citation
) {
}
