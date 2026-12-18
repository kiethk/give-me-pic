package com.givemepic.backend.studio.dto;

import jakarta.validation.constraints.NotBlank;

public record ReviewFlashcardRequest(
        @NotBlank(message = "rating is required")
        String rating
) {
}
