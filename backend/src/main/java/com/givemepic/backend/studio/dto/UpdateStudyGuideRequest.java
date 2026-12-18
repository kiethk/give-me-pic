package com.givemepic.backend.studio.dto;

import jakarta.validation.constraints.Size;

public record UpdateStudyGuideRequest(
        @Size(max = 255, message = "Title must not exceed 255 characters")
        String title,

        @Size(max = 200_000, message = "Content must not exceed 200,000 characters")
        String contentMarkdown
) {
}
