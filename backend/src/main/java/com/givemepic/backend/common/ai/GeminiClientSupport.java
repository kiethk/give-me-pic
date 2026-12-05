package com.givemepic.backend.common.ai;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.util.UriBuilder;

import java.net.URI;
import java.util.List;
import java.util.Map;

/**
 * Shared HTTP client and request helpers for Gemini REST endpoints.
 * Supports overriding the Gemini API base URL and attaching {@code X-Proxy-Secret}
 * when routing through an external proxy (such as a Vercel US East route).
 */
@Component
public class GeminiClientSupport {

    private static final Logger log = LoggerFactory.getLogger(GeminiClientSupport.class);
    static final String DEFAULT_BASE_URL = "https://generativelanguage.googleapis.com/v1beta";
    public static final String PROXY_SECRET_HEADER = "X-Proxy-Secret";

    private final RestClient restClient;
    private final String fallbackApiKey;
    private final String proxySecret;

    @Autowired
    public GeminiClientSupport(
            RestClient.Builder restClientBuilder,
            @Value("${app.ai.gemini-base-url:" + DEFAULT_BASE_URL + "}") String baseUrl,
            @Value("${app.ai.gemini-proxy-secret:}") String proxySecret,
            @Value("${app.ai.gemini-api-key:}") String fallbackApiKey) {
        String normalizedBaseUrl = normalizeBaseUrl(baseUrl);
        this.restClient = restClientBuilder.clone().baseUrl(normalizedBaseUrl).build();
        this.proxySecret = trimToEmpty(proxySecret);
        this.fallbackApiKey = trimToEmpty(fallbackApiKey);

        if (!DEFAULT_BASE_URL.equals(normalizedBaseUrl)) {
            log.info("Gemini AI client configured with custom base URL: {}", normalizedBaseUrl);
        }
    }

    public GeminiClientSupport(RestClient restClient, String fallbackApiKey, String proxySecret) {
        this.restClient = restClient;
        this.fallbackApiKey = trimToEmpty(fallbackApiKey);
        this.proxySecret = trimToEmpty(proxySecret);
    }

    public static GeminiClientSupport forStudio(RestClient restClient, String apiKey) {
        return new GeminiClientSupport(restClient, apiKey, "");
    }

    public boolean isConfigured(String overrideApiKey) {
        return hasText(resolveApiKey(overrideApiKey)) || hasText(proxySecret);
    }

    public String missingConfigMessage() {
        return "GEMINI_API_KEY is not configured";
    }

    public RestClient client() {
        return restClient;
    }

    public void applyHeaders(HttpHeaders headers) {
        if (hasText(proxySecret)) {
            headers.set(PROXY_SECRET_HEADER, proxySecret);
        }
    }

    public URI buildModelUri(
            UriBuilder uriBuilder,
            String model,
            String action,
            Map<String, String> extraQueryParams,
            String overrideApiKey) {
        if (extraQueryParams != null) {
            extraQueryParams.forEach(uriBuilder::queryParam);
        }

        String resolvedKey = resolveApiKey(overrideApiKey);
        if (hasText(resolvedKey)) {
            uriBuilder.queryParam("key", resolvedKey);
        }

        return uriBuilder
                .path("/models/{model}:" + action)
                .build(model);
    }

    public Map<String, Object> buildGenerateRequest(List<Map<String, Object>> parts) {
        return Map.of("contents", List.of(Map.of("role", "user", "parts", parts)));
    }

    @SuppressWarnings("unchecked")
    public Map<String, Object> generateContent(String model, List<Map<String, Object>> parts, String overrideApiKey) {
        return restClient.post()
                .uri(uriBuilder -> buildModelUri(uriBuilder, model, "generateContent", null, overrideApiKey))
                .headers(this::applyHeaders)
                .contentType(MediaType.APPLICATION_JSON)
                .body(buildGenerateRequest(parts))
                .retrieve()
                .body(Map.class);
    }

    @SuppressWarnings("unchecked")
    public String extractFirstCandidateText(Map<String, Object> response, String providerLabel) {
        if (response == null) {
            throw new IllegalStateException(providerLabel + " returned empty response");
        }
        List<Map<String, Object>> candidates = (List<Map<String, Object>>) response.get("candidates");
        if (candidates == null || candidates.isEmpty()) {
            throw new IllegalStateException(providerLabel + " returned no candidates: " + response);
        }
        Map<String, Object> content = (Map<String, Object>) candidates.get(0).get("content");
        if (content == null) {
            throw new IllegalStateException(providerLabel + " candidate missing content: " + response);
        }
        List<Map<String, Object>> parts = (List<Map<String, Object>>) content.get("parts");
        if (parts == null || parts.isEmpty() || !(parts.get(0).get("text") instanceof String text)) {
            throw new IllegalStateException(providerLabel + " candidate missing text part: " + response);
        }
        return text;
    }

    public long resolveRetryDelayMs(HttpClientErrorException e, int attempt, long baseDelayMs) {
        String retryAfterHeader = e.getResponseHeaders() != null
                ? e.getResponseHeaders().getFirst("Retry-After")
                : null;
        if (retryAfterHeader != null) {
            try {
                return Long.parseLong(retryAfterHeader.trim()) * 1_000L;
            } catch (NumberFormatException ignored) {
            }
        }
        return baseDelayMs * (1L << attempt);
    }

    private String resolveApiKey(String overrideApiKey) {
        if (hasText(overrideApiKey)) {
            return overrideApiKey.trim();
        }
        return fallbackApiKey;
    }

    private static String normalizeBaseUrl(String rawBaseUrl) {
        String trimmed = trimToEmpty(rawBaseUrl);
        if (trimmed.isEmpty()) {
            return DEFAULT_BASE_URL;
        }
        return trimmed.endsWith("/") ? trimmed.substring(0, trimmed.length() - 1) : trimmed;
    }

    private static String trimToEmpty(String value) {
        return value != null ? value.trim() : "";
    }

    private static boolean hasText(String value) {
        return value != null && !value.isBlank();
    }
}
