package com.givemepic.backend.studio.dto;

import com.givemepic.backend.chat.dto.CitationResponse;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record StudyGuideResponse(
        UUID id,
        UUID subjectId,
        String title,
        String contentMarkdown,
        List<UUID> sourceMediaIds,
        List<CitationResponse> citations,
        String status,
        String errorMessage,
        Instant createdAt,
        Instant updatedAt
) {
}
