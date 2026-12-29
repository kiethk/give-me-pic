package com.givemepic.backend.common.config;

import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

@Component
@Profile({"prod", "production"})
public class ProductionConfigValidator {

    private static final String DEFAULT_JWT_SECRET = "local-development-secret-change-before-production-1234567890";
    private static final String DEFAULT_STORAGE_ACCESS_KEY = "dev-storage-access-key";
    private static final String DEFAULT_STORAGE_SECRET_KEY = "dev-storage-secret-key";
    private static final String DEFAULT_DB_PASSWORD = "givemepic_dev_password";
    private static final int MIN_JWT_SECRET_BYTES = 32;

    private final String jwtSecret;
    private final boolean cookieSecure;
    private final String frontendOrigin;
    private final String storageEndpoint;
    private final String storageAccessKey;
    private final String storageSecretKey;
    private final String datasourceUrl;
    private final String datasourcePassword;

    public ProductionConfigValidator(
            @Value("${jwt.secret:}") String jwtSecret,
            @Value("${app.cookie-secure:false}") boolean cookieSecure,
            @Value("${app.frontend-origin:}") String frontendOrigin,
            @Value("${app.storage.endpoint:}") String storageEndpoint,
            @Value("${app.storage.access-key:}") String storageAccessKey,
            @Value("${app.storage.secret-key:}") String storageSecretKey,
            @Value("${spring.datasource.url:}") String datasourceUrl,
            @Value("${spring.datasource.password:}") String datasourcePassword
    ) {
        this.jwtSecret = jwtSecret;
        this.cookieSecure = cookieSecure;
        this.frontendOrigin = frontendOrigin;
        this.storageEndpoint = storageEndpoint;
        this.storageAccessKey = storageAccessKey;
        this.storageSecretKey = storageSecretKey;
        this.datasourceUrl = datasourceUrl;
        this.datasourcePassword = datasourcePassword;
    }

    @PostConstruct
    public void validate() {
        List<String> violations = new ArrayList<>();

        if (isBlank(jwtSecret)
                || DEFAULT_JWT_SECRET.equals(jwtSecret.trim())
                || jwtSecret.getBytes(StandardCharsets.UTF_8).length < MIN_JWT_SECRET_BYTES) {
            violations.add("jwt.secret must be non-blank, >= 32 UTF-8 bytes, and not the dev default");
        }

        if (!cookieSecure) {
            violations.add("app.cookie-secure must be true in production");
        }

        validateFrontendOrigin(violations);

        if (isBlank(storageAccessKey) || DEFAULT_STORAGE_ACCESS_KEY.equals(storageAccessKey.trim())) {
            violations.add("app.storage.access-key must be set and not the dev default");
        }

        if (isBlank(storageSecretKey) || DEFAULT_STORAGE_SECRET_KEY.equals(storageSecretKey.trim())) {
            violations.add("app.storage.secret-key must be set and not the dev default");
        }

        if (isBlank(storageEndpoint) || containsLocalhost(storageEndpoint)) {
            violations.add("app.storage.endpoint must be set and must not point to localhost/127.0.0.1");
        }

        if (isBlank(datasourceUrl) || containsLocalhost(datasourceUrl)) {
            violations.add("spring.datasource.url must be set and must not point to localhost/127.0.0.1");
        }

        if (isBlank(datasourcePassword) || DEFAULT_DB_PASSWORD.equals(datasourcePassword.trim())) {
            violations.add("spring.datasource.password must be set and not the dev default");
        }

        if (!violations.isEmpty()) {
            throw new IllegalStateException(
                    "Invalid production configuration: " + String.join("; ", violations)
            );
        }
    }

    private void validateFrontendOrigin(List<String> violations) {
        if (isBlank(frontendOrigin)) {
            violations.add("app.frontend-origin must be set in production");
            return;
        }
        String[] parts = frontendOrigin.split(",", -1);
        for (String raw : parts) {
            String origin = raw.trim();
            if (origin.isEmpty()) {
                violations.add("app.frontend-origin must not contain empty segments");
                return;
            }
            if (origin.contains("*")) {
                violations.add("app.frontend-origin must not contain wildcards (*)");
                return;
            }
            if (containsLocalhost(origin)) {
                violations.add("app.frontend-origin must not contain localhost/127.0.0.1");
                return;
            }
            if (!origin.startsWith("https://")) {
                violations.add("app.frontend-origin entries must use https://");
                return;
            }
        }
    }

    private static boolean isBlank(String value) {
        return value == null || value.trim().isEmpty();
    }

    private static boolean containsLocalhost(String value) {
        String lower = value.toLowerCase();
        return lower.contains("localhost") || lower.contains("127.0.0.1");
    }
}
