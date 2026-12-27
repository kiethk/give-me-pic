package com.givemepic.backend.auth.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record UpdateLanguageRequest(
        @NotBlank(message = "language is required")
        @Size(max = 16, message = "language must not exceed 16 characters")
        String language
) {
}
