package com.givemepic.backend.auth.dto;

import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record RegisterRequest(
        @NotBlank @Email String email,
        @NotBlank @Size(min = 8, message = "Password must be at least 8 characters") String password,
        @NotBlank String displayName,
        @NotNull(message = "You must accept the Terms of Service and Privacy Policy")
        @AssertTrue(message = "You must accept the Terms of Service and Privacy Policy")
        Boolean termsAccepted) {
}
