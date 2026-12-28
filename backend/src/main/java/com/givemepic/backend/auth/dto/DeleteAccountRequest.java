package com.givemepic.backend.auth.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record DeleteAccountRequest(
        @Size(max = 200) String currentPassword,
        @Size(max = 4096) String googleIdToken,
        @NotBlank(message = "Please type DELETE to confirm account deletion")
        @Size(max = 32)
        String confirmationText
) {
}
