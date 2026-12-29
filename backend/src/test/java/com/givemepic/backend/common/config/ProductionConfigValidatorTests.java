package com.givemepic.backend.common.config;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ProductionConfigValidatorTests {

    private static final String VALID_JWT = "this-is-a-secure-random-production-jwt-secret-value-48b";
    private static final String VALID_ORIGIN = "https://givemepic.app,https://www.givemepic.app";
    private static final String VALID_S3_ENDPOINT = "https://project.storage.supabase.co/storage/v1/s3";
    private static final String VALID_DB_URL = "jdbc:postgresql://db.project.supabase.co:5432/postgres";

    private ProductionConfigValidator validValidator() {
        return new ProductionConfigValidator(
                VALID_JWT,
                true,
                VALID_ORIGIN,
                VALID_S3_ENDPOINT,
                "prod-s3-access-key",
                "prod-s3-secret-key",
                VALID_DB_URL,
                "strong-prod-db-password"
        );
    }

    @Test
    void validProductionConfigPasses() {
        assertDoesNotThrow(() -> validValidator().validate());
    }

    @Test
    void rejectsDevDefaultOrShortJwtSecret() {
        var devDefault = new ProductionConfigValidator(
                "local-development-secret-change-before-production-1234567890",
                true, VALID_ORIGIN, VALID_S3_ENDPOINT, "ak", "sk", VALID_DB_URL, "pw"
        );
        assertThrows(IllegalStateException.class, devDefault::validate);

        var shortSecret = new ProductionConfigValidator(
                "too-short",
                true, VALID_ORIGIN, VALID_S3_ENDPOINT, "ak", "sk", VALID_DB_URL, "pw"
        );
        assertThrows(IllegalStateException.class, shortSecret::validate);
    }

    @Test
    void rejectsInsecureCookie() {
        var validator = new ProductionConfigValidator(
                VALID_JWT, false, VALID_ORIGIN, VALID_S3_ENDPOINT, "ak", "sk", VALID_DB_URL, "pw"
        );
        var ex = assertThrows(IllegalStateException.class, validator::validate);
        assertTrue(ex.getMessage().contains("cookie-secure"));
    }

    @Test
    void rejectsWildcardLocalhostOrHttpFrontendOrigin() {
        for (String bad : new String[]{"*", "https://*.example.com", "http://givemepic.app", "https://localhost:3000", "https://givemepic.app,"}) {
            var validator = new ProductionConfigValidator(
                    VALID_JWT, true, bad, VALID_S3_ENDPOINT, "ak", "sk", VALID_DB_URL, "pw"
            );
            assertThrows(IllegalStateException.class, validator::validate, "Expected failure for origin: " + bad);
        }
    }

    @Test
    void rejectsBlankOrDevStorageAndDatabaseDefaults() {
        var devStorageKey = new ProductionConfigValidator(
                VALID_JWT, true, VALID_ORIGIN, VALID_S3_ENDPOINT, "dev-storage-access-key", "sk", VALID_DB_URL, "pw"
        );
        assertThrows(IllegalStateException.class, devStorageKey::validate);

        var blankStorageSecret = new ProductionConfigValidator(
                VALID_JWT, true, VALID_ORIGIN, VALID_S3_ENDPOINT, "ak", "   ", VALID_DB_URL, "pw"
        );
        assertThrows(IllegalStateException.class, blankStorageSecret::validate);

        var localhostStorage = new ProductionConfigValidator(
                VALID_JWT, true, VALID_ORIGIN, "http://localhost:9000", "ak", "sk", VALID_DB_URL, "pw"
        );
        assertThrows(IllegalStateException.class, localhostStorage::validate);

        var localhostDb = new ProductionConfigValidator(
                VALID_JWT, true, VALID_ORIGIN, VALID_S3_ENDPOINT, "ak", "sk", "jdbc:postgresql://localhost:5432/givemepic", "pw"
        );
        assertThrows(IllegalStateException.class, localhostDb::validate);

        var devDbPassword = new ProductionConfigValidator(
                VALID_JWT, true, VALID_ORIGIN, VALID_S3_ENDPOINT, "ak", "sk", VALID_DB_URL, "givemepic_dev_password"
        );
        assertThrows(IllegalStateException.class, devDbPassword::validate);
    }
}
