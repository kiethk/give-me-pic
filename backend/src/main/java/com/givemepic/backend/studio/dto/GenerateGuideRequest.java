package com.givemepic.backend.studio.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

public record GenerateGuideRequest(
        @NotNull(message = "subjectId is required")
        UUID subjectId,

        @Size(max = 20, message = "At most 20 source media items may be selected")
        List<UUID> mediaIds,

        @Size(max = 255, message = "Title must not exceed 255 characters")
        String title,

        @Size(max = 16, message = "outputLanguage must not exceed 16 characters")
        String outputLanguage
) {
}
