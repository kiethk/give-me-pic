package com.givemepic.backend.auth.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.givemepic.backend.auth.entity.RefreshToken;
import com.givemepic.backend.auth.entity.User;
import com.givemepic.backend.auth.repository.RefreshTokenRepository;
import com.givemepic.backend.auth.repository.UserRepository;
import com.givemepic.backend.auth.service.RefreshTokenCleanupJob;
import org.junit.jupiter.api.Test;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import jakarta.servlet.http.Cookie;
import com.givemepic.backend.auth.service.GoogleTokenVerifier;
import com.givemepic.backend.auth.dto.GoogleTokenPayload;
import com.givemepic.backend.media.storage.ObjectStorageService;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class AuthControllerIntegrationTests {

    private static final ObjectMapper OBJECT_MAPPER = new ObjectMapper();

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private RefreshTokenRepository refreshTokenRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private RefreshTokenCleanupJob refreshTokenCleanupJob;

    @MockitoBean
    private GoogleTokenVerifier googleTokenVerifier;

    @MockitoBean
    private ObjectStorageService objectStorageService;

    @Test
    void registerIsPublicAndReturnsTokens() throws Exception {
        String email = "test-" + UUID.randomUUID() + "@example.com";
        String request = "{\"email\":\"" + email
                + "\",\"password\":\"password123\",\"displayName\":\"Test User\",\"termsAccepted\":true}";

        mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(request))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.accessToken").isNotEmpty())
                .andExpect(jsonPath("$.refreshToken").isNotEmpty())
                .andExpect(jsonPath("$.email").value(email));
    }

    @Test
    void registerRejectsInvalidRequest() throws Exception {
        mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"invalid-email\",\"password\":\"short\",\"displayName\":\"\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors").isMap());
    }

    @Test
    void registerRejectsDuplicateEmail() throws Exception {
        String email = "duplicate-" + UUID.randomUUID() + "@example.com";
        String request = "{\"email\":\"" + email
                + "\",\"password\":\"password123\",\"displayName\":\"Test User\",\"termsAccepted\":true}";

        mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(request))
                .andExpect(status().isCreated());

        mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(request))
                .andExpect(status().isConflict());
    }

    @Test
    void loginReturnsTokensForValidCredentials() throws Exception {
        String email = "login-" + UUID.randomUUID() + "@example.com";
        String registerRequest = "{\"email\":\"" + email
                + "\",\"password\":\"password123\",\"displayName\":\"Test User\",\"termsAccepted\":true}";

        mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(registerRequest))
                .andExpect(status().isCreated());

        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + email + "\",\"password\":\"password123\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken").isNotEmpty())
                .andExpect(jsonPath("$.refreshToken").isNotEmpty())
                .andExpect(jsonPath("$.email").value(email));
    }

    @Test
    void loginRejectsWrongPassword() throws Exception {
        String email = "wrong-password-" + UUID.randomUUID() + "@example.com";
        String registerRequest = "{\"email\":\"" + email
                + "\",\"password\":\"password123\",\"displayName\":\"Test User\",\"termsAccepted\":true}";

        mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(registerRequest))
                .andExpect(status().isCreated());

        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + email + "\",\"password\":\"wrong-password\"}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void meReturnsProfileWithAccessCookie() throws Exception {
        String email = "me-" + UUID.randomUUID() + "@example.com";
        String registerRequest = "{\"email\":\"" + email
                + "\",\"password\":\"password123\",\"displayName\":\"Test User\",\"termsAccepted\":true}";

        MockHttpServletResponse registerResponse = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(registerRequest))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse();

        Cookie accessCookie = registerResponse.getCookie("access_token");

        mockMvc.perform(get("/api/auth/me")
                        .cookie(accessCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value(email))
                .andExpect(jsonPath("$.displayName").value("Test User"));
    }

    @Test
    void meRejectsRequestWithoutCookie() throws Exception {
        mockMvc.perform(get("/api/auth/me"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void logoutClearsAuthCookies() throws Exception {
        mockMvc.perform(post("/api/auth/logout"))
                .andExpect(status().isNoContent())
                .andExpect(result -> {
                    org.hamcrest.MatcherAssert.assertThat(result.getResponse().getHeaders("Set-Cookie"),
                            org.hamcrest.Matchers.hasSize(2));
                    org.hamcrest.MatcherAssert.assertThat(result.getResponse().getHeaders("Set-Cookie").toString(),
                            org.hamcrest.Matchers.allOf(
                                    org.hamcrest.Matchers.containsString("access_token="),
                                    org.hamcrest.Matchers.containsString("refresh_token=")));
                });
    }

    @Test
    void loginRateLimitingReturns429AfterExceedingThreshold() throws Exception {
        String clientIp = "198.51.100." + (int) (Math.random() * 200 + 1);

        for (int i = 0; i < 5; i++) {
            mockMvc.perform(post("/api/auth/login")
                            .header("X-Forwarded-For", clientIp)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"email\":\"rate-limit@example.com\",\"password\":\"wrong\"}"))
                    .andExpect(status().isUnauthorized());
        }

        // 6th request from the same IP must be rate limited (429)
        mockMvc.perform(post("/api/auth/login")
                        .header("X-Forwarded-For", clientIp)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"rate-limit@example.com\",\"password\":\"wrong\"}"))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.message").value("Too many requests. Please try again later."));
    }

    @Test
    void googleLoginReturnsTokensForValidIdToken() throws Exception {
        String googleEmail = "google-" + UUID.randomUUID() + "@example.com";
        GoogleTokenPayload payload = new GoogleTokenPayload(
                "google-sub-" + UUID.randomUUID(),
                googleEmail,
                "true",
                "Google User",
                "https://example.com/avatar.png",
                "test-aud",
                "https://accounts.google.com"
        );
        org.mockito.Mockito.when(googleTokenVerifier.verify("valid-google-id-token")).thenReturn(payload);

        mockMvc.perform(post("/api/auth/google")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"idToken\":\"valid-google-id-token\",\"termsAccepted\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken").isNotEmpty())
                .andExpect(jsonPath("$.refreshToken").isNotEmpty())
                .andExpect(jsonPath("$.email").value(googleEmail))
                .andExpect(result -> {
                    org.hamcrest.MatcherAssert.assertThat(result.getResponse().getHeaders("Set-Cookie"),
                            org.hamcrest.Matchers.hasSize(2));
                    org.hamcrest.MatcherAssert.assertThat(result.getResponse().getHeaders("Set-Cookie").toString(),
                            org.hamcrest.Matchers.allOf(
                                    org.hamcrest.Matchers.containsString("access_token="),
                                    org.hamcrest.Matchers.containsString("refresh_token=")));
                });
    }

    @Test
    void googleLoginRejectsEmptyIdToken() throws Exception {
        mockMvc.perform(post("/api/auth/google")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"idToken\":\"\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void googleLoginRejectsInvalidGoogleToken() throws Exception {
        when(googleTokenVerifier.verify("invalid-token"))
                .thenThrow(new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Google ID token is invalid or has expired"));

        mockMvc.perform(post("/api/auth/google")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"idToken\":\"invalid-token\"}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void refreshRotatesTokensFromJsonBodyAndRevokesOldToken() throws Exception {
        String email = "refresh-json-" + UUID.randomUUID() + "@example.com";
        MockHttpServletResponse registerRes = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"password123\",\"displayName\":\"Refresh User\",\"termsAccepted\":true}"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse();

        JsonNode regJson = OBJECT_MAPPER.readTree(registerRes.getContentAsString());
        String r1 = regJson.get("refreshToken").asText();

        MockHttpServletResponse refreshRes = mockMvc.perform(post("/api/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"refreshToken\":\"" + r1 + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken").isNotEmpty())
                .andExpect(jsonPath("$.refreshToken").isNotEmpty())
                .andExpect(jsonPath("$.email").value(email))
                .andReturn()
                .getResponse();

        JsonNode refreshJson = OBJECT_MAPPER.readTree(refreshRes.getContentAsString());
        String r2 = refreshJson.get("refreshToken").asText();
        assertThat(r2).isNotEqualTo(r1);
        assertThat(refreshRes.getHeaders("Set-Cookie")).hasSize(2);

        RefreshToken r1Entity = refreshTokenRepository.findByTokenHash(sha256Base64(r1)).orElseThrow();
        assertThat(r1Entity.getRevoked()).isTrue();
    }

    @Test
    void refreshFallsBackToCookieWhenBodyOmitted() throws Exception {
        String email = "refresh-cookie-" + UUID.randomUUID() + "@example.com";
        MockHttpServletResponse registerRes = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"password123\",\"displayName\":\"Cookie User\",\"termsAccepted\":true}"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse();

        Cookie refreshCookie = registerRes.getCookie("refresh_token");
        assertThat(refreshCookie).isNotNull();

        MockHttpServletResponse refreshRes = mockMvc.perform(post("/api/auth/refresh")
                        .cookie(refreshCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken").isNotEmpty())
                .andExpect(jsonPath("$.refreshToken").isNotEmpty())
                .andReturn()
                .getResponse();

        assertThat(refreshRes.getCookie("refresh_token")).isNotNull();
        assertThat(refreshRes.getCookie("refresh_token").getValue()).isNotEqualTo(refreshCookie.getValue());
    }

    @Test
    void refreshReplayRevokesAllUserTokensAndCommitsAfter401() throws Exception {
        String email = "refresh-replay-" + UUID.randomUUID() + "@example.com";
        MockHttpServletResponse registerRes = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"password123\",\"displayName\":\"Replay User\",\"termsAccepted\":true}"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse();

        String r1 = OBJECT_MAPPER.readTree(registerRes.getContentAsString()).get("refreshToken").asText();

        MockHttpServletResponse refreshRes = mockMvc.perform(post("/api/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"refreshToken\":\"" + r1 + "\"}"))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse();

        String r2 = OBJECT_MAPPER.readTree(refreshRes.getContentAsString()).get("refreshToken").asText();

        // Replay already-revoked r1 -> 401 AND must commit revocation of active r2
        mockMvc.perform(post("/api/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"refreshToken\":\"" + r1 + "\"}"))
                .andExpect(status().isUnauthorized());

        RefreshToken r2Entity = refreshTokenRepository.findByTokenHash(sha256Base64(r2)).orElseThrow();
        assertThat(r2Entity.getRevoked()).isTrue();
    }

    @Test
    void refreshRejectsExpiredOrDeactivatedUser() throws Exception {
        String email = "refresh-expired-" + UUID.randomUUID() + "@example.com";
        MockHttpServletResponse registerRes = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"password123\",\"displayName\":\"Expired User\",\"termsAccepted\":true}"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse();

        JsonNode regJson = OBJECT_MAPPER.readTree(registerRes.getContentAsString());
        UUID userId = UUID.fromString(regJson.get("userId").asText());

        String expiredRaw = "expired-token-" + UUID.randomUUID();
        refreshTokenRepository.save(RefreshToken.builder()
                .userId(userId)
                .tokenHash(sha256Base64(expiredRaw))
                .expiresAt(Instant.now().minus(1, ChronoUnit.MINUTES))
                .revoked(false)
                .build());

        mockMvc.perform(post("/api/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"refreshToken\":\"" + expiredRaw + "\"}"))
                .andExpect(status().isUnauthorized());

        String activeRaw = regJson.get("refreshToken").asText();
        User user = userRepository.findById(userId).orElseThrow();
        user.setIsActive(false);
        userRepository.save(user);

        mockMvc.perform(post("/api/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"refreshToken\":\"" + activeRaw + "\"}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void logoutRevokesTokenFromJsonBodyAndStillAcceptsHeaderlessEmptyBody() throws Exception {
        // Headerless empty-body web logout must still succeed with 204
        mockMvc.perform(post("/api/auth/logout"))
                .andExpect(status().isNoContent());

        String email = "logout-revoke-" + UUID.randomUUID() + "@example.com";
        MockHttpServletResponse registerRes = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"password123\",\"displayName\":\"Logout User\",\"termsAccepted\":true}"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse();

        String r1 = OBJECT_MAPPER.readTree(registerRes.getContentAsString()).get("refreshToken").asText();

        mockMvc.perform(post("/api/auth/logout")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"refreshToken\":\"" + r1 + "\"}"))
                .andExpect(status().isNoContent());

        RefreshToken r1Entity = refreshTokenRepository.findByTokenHash(sha256Base64(r1)).orElseThrow();
        assertThat(r1Entity.getRevoked()).isTrue();

        mockMvc.perform(post("/api/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"refreshToken\":\"" + r1 + "\"}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void refreshRateLimitingReturns429After30RequestsPerIp() throws Exception {
        String clientIp = "203.0.113." + (int) (Math.random() * 200 + 1);

        for (int i = 0; i < 30; i++) {
            mockMvc.perform(post("/api/auth/refresh")
                            .header("X-Forwarded-For", clientIp)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"refreshToken\":\"missing-token-" + i + "\"}"))
                    .andExpect(status().isUnauthorized());
        }

        mockMvc.perform(post("/api/auth/refresh")
                        .header("X-Forwarded-For", clientIp)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"refreshToken\":\"missing-token-31\"}"))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.message").value("Too many requests. Please try again later."));
    }

    @Test
    void cleanupJobDeletesTokensExpiredOver7DaysAgo() throws Exception {
        String email = "cleanup-" + UUID.randomUUID() + "@example.com";
        MockHttpServletResponse registerRes = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"password123\",\"displayName\":\"Cleanup User\",\"termsAccepted\":true}"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse();

        UUID userId = UUID.fromString(OBJECT_MAPPER.readTree(registerRes.getContentAsString()).get("userId").asText());

        String oldHash = sha256Base64("expired-8d-" + UUID.randomUUID());
        String recentHash = sha256Base64("expired-2d-" + UUID.randomUUID());

        refreshTokenRepository.save(RefreshToken.builder()
                .userId(userId)
                .tokenHash(oldHash)
                .expiresAt(Instant.now().minus(8, ChronoUnit.DAYS))
                .revoked(false)
                .build());

        refreshTokenRepository.save(RefreshToken.builder()
                .userId(userId)
                .tokenHash(recentHash)
                .expiresAt(Instant.now().minus(2, ChronoUnit.DAYS))
                .revoked(false)
                .build());

        refreshTokenCleanupJob.purgeExpiredRefreshTokens();

        assertThat(refreshTokenRepository.findByTokenHash(oldHash)).isEmpty();
        assertThat(refreshTokenRepository.findByTokenHash(recentHash)).isPresent();
    }

    @Test
    void updateLanguagePersistsNormalizedLocaleAndPreservesProfileFields() throws Exception {
        String email = "lang-" + UUID.randomUUID() + "@example.com";
        MockHttpServletResponse registerRes = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"password123\",\"displayName\":\"Original User\",\"termsAccepted\":true}"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse();

        Cookie accessCookie = registerRes.getCookie("access_token");

        mockMvc.perform(get("/api/auth/me")
                        .cookie(accessCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.preferredLanguage").value(org.hamcrest.Matchers.nullValue()));

        mockMvc.perform(patch("/api/auth/me")
                        .cookie(accessCookie)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"displayName\":\"Renamed User\",\"avatarUrl\":\"https://example.com/pic.png\"}"))
                .andExpect(status().isOk());

        mockMvc.perform(patch("/api/auth/language")
                        .cookie(accessCookie)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"language\":\" VI \"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.preferredLanguage").value("vi"))
                .andExpect(jsonPath("$.displayName").value("Renamed User"))
                .andExpect(jsonPath("$.avatarUrl").value("https://example.com/pic.png"))
                .andExpect(jsonPath("$.hasPassword").value(true));

        mockMvc.perform(get("/api/auth/me")
                        .cookie(accessCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.preferredLanguage").value("vi"));

        mockMvc.perform(patch("/api/auth/language")
                        .cookie(accessCookie)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"language\":\"en\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.preferredLanguage").value("en"));
    }

    @Test
    void updateLanguageRejectsInvalidBlankAndUnauthenticated() throws Exception {
        mockMvc.perform(patch("/api/auth/language")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"language\":\"vi\"}"))
                .andExpect(status().isUnauthorized());

        String email = "lang-invalid-" + UUID.randomUUID() + "@example.com";
        MockHttpServletResponse registerRes = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"password123\",\"displayName\":\"Lang User\",\"termsAccepted\":true}"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse();

        Cookie accessCookie = registerRes.getCookie("access_token");

        mockMvc.perform(patch("/api/auth/language")
                        .cookie(accessCookie)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"language\":\"fr\"}"))
                .andExpect(status().isBadRequest());

        mockMvc.perform(patch("/api/auth/language")
                        .cookie(accessCookie)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"language\":\"\"}"))
                .andExpect(status().isBadRequest());

        mockMvc.perform(patch("/api/auth/language")
                        .cookie(accessCookie)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"language\":\"en; DROP TABLE users\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void registerRequiresTermsAcceptedAndPersistsConsentMetadata() throws Exception {
        String email = "consent-check-" + UUID.randomUUID() + "@example.com";

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"password123\",\"displayName\":\"No Consent\",\"termsAccepted\":false}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("Terms of Service")));

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"password123\",\"displayName\":\"Missing Consent\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").isNotEmpty());

        MockHttpServletResponse ok = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"password123\",\"displayName\":\"Consented User\",\"termsAccepted\":true}"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse();

        User saved = userRepository.findByEmailIgnoreCase(email).orElseThrow();
        assertThat(saved.getTermsAcceptedAt()).isNotNull();
        assertThat(saved.getTermsVersion()).isEqualTo("2026-12-28");
        assertThat(ok.getCookie("access_token")).isNotNull();
    }

    @Test
    void googleLoginRequiresConsentForBrandNewUserAndAllowsReturningUser() throws Exception {
        String email = "google-consent-" + UUID.randomUUID() + "@example.com";
        GoogleTokenPayload payload = new GoogleTokenPayload(
                "sub-" + UUID.randomUUID(),
                email,
                "true",
                "Google Beta User",
                null,
                "client-id",
                "https://accounts.google.com"
        );
        when(googleTokenVerifier.verify("tok-new")).thenReturn(payload);

        mockMvc.perform(post("/api/auth/google")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"idToken\":\"tok-new\"}"))
                .andExpect(status().isPreconditionRequired())
                .andExpect(jsonPath("$.code").value("CONSENT_REQUIRED"));

        mockMvc.perform(post("/api/auth/google")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"idToken\":\"tok-new\",\"termsAccepted\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value(email));

        // Returning user does not need termsAccepted again
        mockMvc.perform(post("/api/auth/google")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"idToken\":\"tok-new\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value(email));
    }

    @Test
    void deleteAccountValidatesReauthRevokesJwtAndCleansS3Prefixes() throws Exception {
        String email = "delete-me-" + UUID.randomUUID() + "@example.com";
        MockHttpServletResponse registerRes = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"password123\",\"displayName\":\"Delete User\",\"termsAccepted\":true}"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse();

        JsonNode json = OBJECT_MAPPER.readTree(registerRes.getContentAsString());
        UUID userId = UUID.fromString(json.get("userId").asText());
        String accessToken = json.get("accessToken").asText();

        // Wrong confirmation text
        mockMvc.perform(delete("/api/auth/account")
                        .header("Authorization", "Bearer " + accessToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"currentPassword\":\"password123\",\"confirmationText\":\"NOPE\"}"))
                .andExpect(status().isBadRequest());

        // Wrong password
        mockMvc.perform(delete("/api/auth/account")
                        .header("Authorization", "Bearer " + accessToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"currentPassword\":\"wrong-pass\",\"confirmationText\":\"DELETE\"}"))
                .andExpect(status().isBadRequest());

        // Valid deletion
        MockHttpServletResponse deleteRes = mockMvc.perform(delete("/api/auth/account")
                        .header("Authorization", "Bearer " + accessToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"currentPassword\":\"password123\",\"confirmationText\":\"DELETE\"}"))
                .andExpect(status().isNoContent())
                .andReturn()
                .getResponse();

        assertThat(userRepository.existsById(userId)).isFalse();
        assertThat(deleteRes.getCookie("access_token").getMaxAge()).isZero();
        assertThat(deleteRes.getCookie("refresh_token").getMaxAge()).isZero();
        assertThat(deleteRes.getCookie("refresh_token").getPath()).isEqualTo("/api/auth");

        // Unexpired JWT is immediately rejected (no 15-minute zombie window)
        mockMvc.perform(get("/api/auth/me")
                        .header("Authorization", "Bearer " + accessToken))
                .andExpect(status().isUnauthorized());

        verify(objectStorageService, timeout(2_000)).deleteByPrefix("users/" + userId + "/");
        verify(objectStorageService, timeout(2_000)).deleteByPrefix("avatars/" + userId + "/");
    }

    @Test
    void deleteGoogleOnlyAccountRequiresMatchingGoogleIdToken() throws Exception {
        String email = "google-delete-" + UUID.randomUUID() + "@example.com";
        String sub = "sub-del-" + UUID.randomUUID();
        GoogleTokenPayload ownPayload = new GoogleTokenPayload(
                sub, email, "true", "Google Del", null, "client-id", "https://accounts.google.com");
        GoogleTokenPayload otherPayload = new GoogleTokenPayload(
                "other-sub", "other-" + UUID.randomUUID() + "@example.com", "true", "Other", null, "client-id", "https://accounts.google.com");
        when(googleTokenVerifier.verify("tok-own")).thenReturn(ownPayload);
        when(googleTokenVerifier.verify("tok-other")).thenReturn(otherPayload);

        MockHttpServletResponse loginRes = mockMvc.perform(post("/api/auth/google")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"idToken\":\"tok-own\",\"termsAccepted\":true}"))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse();
        String accessToken = OBJECT_MAPPER.readTree(loginRes.getContentAsString()).get("accessToken").asText();

        mockMvc.perform(delete("/api/auth/account")
                        .header("Authorization", "Bearer " + accessToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"confirmationText\":\"DELETE\"}"))
                .andExpect(status().isBadRequest());

        mockMvc.perform(delete("/api/auth/account")
                        .header("Authorization", "Bearer " + accessToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"googleIdToken\":\"tok-other\",\"confirmationText\":\"DELETE\"}"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(delete("/api/auth/account")
                        .header("Authorization", "Bearer " + accessToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"googleIdToken\":\"tok-own\",\"confirmationText\":\"DELETE\"}"))
                .andExpect(status().isNoContent());

        assertThat(userRepository.findByEmailIgnoreCase(email)).isEmpty();
    }

    private String sha256Base64(String rawToken) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        byte[] hash = digest.digest(rawToken.getBytes(StandardCharsets.UTF_8));
        return Base64.getEncoder().encodeToString(hash);
    }
}