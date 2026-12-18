package com.givemepic.backend.studio.dto;

import java.time.Instant;
import java.util.UUID;

public record StudyGuideSummary(
        UUID id,
        UUID subjectId,
        String title,
        String status,
        String errorMessage,
        Instant updatedAt
) {
}
