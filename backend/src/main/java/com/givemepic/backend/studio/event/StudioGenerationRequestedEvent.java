package com.givemepic.backend.studio.event;

import java.util.List;
import java.util.UUID;

public record StudioGenerationRequestedEvent(
        String artifactType,
        UUID artifactId,
        UUID userId,
        UUID subjectId,
        List<UUID> sourceMediaIds,
        int requestedCount,
        String quotaYearMonth,
        String outputLanguage
) {
}
