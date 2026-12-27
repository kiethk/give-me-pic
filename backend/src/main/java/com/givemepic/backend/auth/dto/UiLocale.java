package com.givemepic.backend.auth.dto;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.util.Locale;

public enum UiLocale {
    EN("en"),
    VI("vi");

    private final String code;

    UiLocale(String code) {
        this.code = code;
    }

    public String code() {
        return code;
    }

    public static UiLocale fromCode(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported language");
        }
        String normalized = raw.trim().toLowerCase(Locale.ROOT);
        for (UiLocale locale : values()) {
            if (locale.code.equals(normalized)) {
                return locale;
            }
        }
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported language");
    }
}
