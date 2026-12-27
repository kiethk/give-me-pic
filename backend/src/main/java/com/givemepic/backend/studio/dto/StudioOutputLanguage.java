package com.givemepic.backend.studio.dto;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.util.Locale;

public enum StudioOutputLanguage {
    AUTO("auto", null),
    VI("vi", "Vietnamese"),
    EN("en", "English"),
    JA("ja", "Japanese"),
    KO("ko", "Korean"),
    ZH("zh", "Simplified Chinese"),
    FR("fr", "French"),
    DE("de", "German"),
    ES("es", "Spanish");

    private final String code;
    private final String promptLanguageName;

    StudioOutputLanguage(String code, String promptLanguageName) {
        this.code = code;
        this.promptLanguageName = promptLanguageName;
    }

    public String code() {
        return code;
    }

    public String promptLanguageName() {
        return promptLanguageName;
    }

    public static StudioOutputLanguage fromCode(String raw) {
        if (raw == null || raw.isBlank()) {
            return AUTO;
        }
        String normalized = raw.trim().toLowerCase(Locale.ROOT);
        for (StudioOutputLanguage language : values()) {
            if (language.code.equals(normalized)) {
                return language;
            }
        }
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported output language");
    }
}
