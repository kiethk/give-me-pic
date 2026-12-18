package com.givemepic.backend.media.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.givemepic.backend.common.ai.GeminiClientSupport;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.ClientHttpRequestFactory;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;

@Service
public class GeminiLlmProvider implements LlmProvider {

    private static final Logger log = LoggerFactory.getLogger(GeminiLlmProvider.class);

    private static final int MAX_RETRIES = 3;
    private static final long BASE_DELAY_MS = 1_000L;
    private static final Duration STUDIO_CONNECT_TIMEOUT = Duration.ofSeconds(10);
    private static final Duration STUDIO_READ_TIMEOUT = Duration.ofSeconds(55);
    private static final int STUDIO_MAX_OUTPUT_TOKENS = 4096;
    private static final double STUDIO_TEMPERATURE = 0.3d;

    private final GeminiClientSupport clientSupport;
    private final RestClient studioRestClient;
    private final String apiKey;
    private final String model;
    private final String studioModel;
    private final ObjectMapper objectMapper;

    @Autowired
    public GeminiLlmProvider(
            GeminiClientSupport clientSupport,
            @Value("${app.chat.gemini-api-key:}") String apiKey,
            @Value("${app.chat.model:gemini-3.1-flash-lite}") String model,
            @Value("${app.studio.model:${app.chat.model:gemini-3.1-flash-lite}}") String studioModel) {
        this.clientSupport = clientSupport;
        this.studioRestClient = clientSupport.client().mutate()
                .requestFactory(createStudioRequestFactory())
                .build();
        this.apiKey = apiKey;
        this.model = model;
        this.studioModel = (studioModel != null && !studioModel.isBlank()) ? studioModel.trim() : model;
        this.objectMapper = new ObjectMapper();
    }

    GeminiLlmProvider(RestClient restClient, String apiKey, String model) {
        this(GeminiClientSupport.forStudio(restClient, apiKey), apiKey, model, model, new ObjectMapper());
    }

    GeminiLlmProvider(RestClient restClient, String apiKey, String model, ObjectMapper objectMapper) {
        this(GeminiClientSupport.forStudio(restClient, apiKey), apiKey, model, model, objectMapper);
    }

    GeminiLlmProvider(GeminiClientSupport clientSupport, String apiKey, String model, ObjectMapper objectMapper) {
        this(clientSupport, apiKey, model, model, objectMapper);
    }

    GeminiLlmProvider(
            GeminiClientSupport clientSupport,
            String apiKey,
            String model,
            String studioModel,
            ObjectMapper objectMapper) {
        this.clientSupport = clientSupport;
        this.studioRestClient = clientSupport.client();
        this.apiKey = apiKey;
        this.model = model;
        this.studioModel = (studioModel != null && !studioModel.isBlank()) ? studioModel.trim() : model;
        this.objectMapper = objectMapper != null ? objectMapper : new ObjectMapper();
    }

    private static ClientHttpRequestFactory createStudioRequestFactory() {
        HttpClient httpClient = HttpClient.newBuilder()
                .connectTimeout(STUDIO_CONNECT_TIMEOUT)
                .build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(httpClient);
        factory.setReadTimeout(STUDIO_READ_TIMEOUT);
        return factory;
    }

    @Override
    public String modelName() {
        return model;
    }

    @Override
    public String generateAnswer(String prompt) {
        if (!clientSupport.isConfigured(apiKey)) {
            throw new IllegalStateException(clientSupport.missingConfigMessage());
        }

        HttpClientErrorException lastException = null;
        for (int attempt = 0; attempt < MAX_RETRIES; attempt++) {
            try {
                return doGenerate(prompt);
            } catch (HttpClientErrorException e) {
                int status = e.getStatusCode().value();
                if (!isRetryableStatus(status)) {
                    throw e;
                }
                lastException = e;
                long delayMs = clientSupport.resolveRetryDelayMs(e, attempt, BASE_DELAY_MS);
                log.warn("Gemini chat HTTP {} (attempt {}/{}), retrying in {}ms", status, attempt + 1, MAX_RETRIES, delayMs);
                sleepBackoff(delayMs, "Chat completion interrupted during backoff");
            }
        }
        throw new IllegalStateException("Gemini chat failed after " + MAX_RETRIES + " retries", lastException);
    }

    @Override
    public String generateJson(String prompt) {
        if (!clientSupport.isConfigured(apiKey)) {
            throw new IllegalStateException(clientSupport.missingConfigMessage());
        }

        Map<String, Object> requestBody = Map.of(
                "contents", List.of(Map.of("role", "user", "parts", List.of(Map.of("text", prompt)))),
                "generationConfig", Map.of(
                        "responseMimeType", "application/json",
                        "temperature", STUDIO_TEMPERATURE,
                        "maxOutputTokens", STUDIO_MAX_OUTPUT_TOKENS
                )
        );

        HttpClientErrorException lastException = null;
        for (int attempt = 0; attempt < MAX_RETRIES; attempt++) {
            try {
                String result = studioRestClient.post()
                        .uri(uriBuilder -> clientSupport.buildModelUri(
                                uriBuilder, studioModel, "streamGenerateContent", Map.of("alt", "sse"), apiKey))
                        .headers(clientSupport::applyHeaders)
                        .contentType(MediaType.APPLICATION_JSON)
                        .body(requestBody)
                        .exchange((request, response) -> {
                            if (response.getStatusCode().isError()) {
                                byte[] errorBody = readBodyBytes(response.getBody());
                                HttpHeaders headers = new HttpHeaders();
                                headers.putAll(response.getHeaders());
                                throw HttpClientErrorException.create(
                                        response.getStatusCode(),
                                        response.getStatusText(),
                                        headers,
                                        errorBody,
                                        StandardCharsets.UTF_8
                                );
                            }
                            return bufferSseJson(response.getBody());
                        });
                if (result == null || result.isBlank()) {
                    throw new IllegalStateException("Gemini studio generation returned empty response");
                }
                return result;
            } catch (HttpClientErrorException e) {
                int status = e.getStatusCode().value();
                if (!isRetryableStatus(status)) {
                    throw e;
                }
                lastException = e;
                long delayMs = clientSupport.resolveRetryDelayMs(e, attempt, BASE_DELAY_MS);
                log.warn("Gemini studio HTTP {} (attempt {}/{}), retrying in {}ms", status, attempt + 1, MAX_RETRIES, delayMs);
                sleepBackoff(delayMs, "Studio JSON generation interrupted during backoff");
            }
        }
        throw new IllegalStateException("Gemini studio generation failed after " + MAX_RETRIES + " retries", lastException);
    }

    @Override
    public void streamAnswer(String prompt, Consumer<String> onChunk, Runnable onComplete, Consumer<Throwable> onError) {
        if (!clientSupport.isConfigured(apiKey)) {
            onError.accept(new IllegalStateException(clientSupport.missingConfigMessage()));
            return;
        }

        HttpClientErrorException lastException = null;
        for (int attempt = 0; attempt < MAX_RETRIES; attempt++) {
            try {
                clientSupport.client().post()
                        .uri(uriBuilder -> clientSupport.buildModelUri(
                                uriBuilder, model, "streamGenerateContent", Map.of("alt", "sse"), apiKey))
                        .headers(clientSupport::applyHeaders)
                        .contentType(MediaType.APPLICATION_JSON)
                        .body(clientSupport.buildGenerateRequest(List.of(Map.of("text", prompt))))
                        .exchange((request, response) -> {
                            if (response.getStatusCode().isError()) {
                                byte[] errorBody = readBodyBytes(response.getBody());
                                HttpHeaders headers = new HttpHeaders();
                                headers.putAll(response.getHeaders());
                                throw HttpClientErrorException.create(
                                        response.getStatusCode(),
                                        response.getStatusText(),
                                        headers,
                                        errorBody,
                                        StandardCharsets.UTF_8
                                );
                            }
                            try (BufferedReader reader = new BufferedReader(
                                    new InputStreamReader(response.getBody(), StandardCharsets.UTF_8))) {
                                String line;
                                while ((line = reader.readLine()) != null) {
                                    line = line.trim();
                                    if (line.startsWith("data:")) {
                                        String json = line.substring(5).trim();
                                        if (!json.isEmpty() && !"[DONE]".equals(json)) {
                                            dispatchSseChunk(json, onChunk);
                                        }
                                    }
                                }
                            }
                            return null;
                        });
                onComplete.run();
                return;
            } catch (HttpClientErrorException e) {
                int status = e.getStatusCode().value();
                if (!isRetryableStatus(status)) {
                    log.error("Gemini stream non-retryable error ({}): {}", status, e.getMessage());
                    onError.accept(e);
                    return;
                }
                lastException = e;
                long delayMs = clientSupport.resolveRetryDelayMs(e, attempt, BASE_DELAY_MS);
                log.warn("Gemini stream HTTP {} (attempt {}/{}), retrying in {}ms...", status, attempt + 1, MAX_RETRIES, delayMs);
                try {
                    Thread.sleep(delayMs);
                } catch (InterruptedException ie) {
                    Thread.currentThread().interrupt();
                    onError.accept(ie);
                    return;
                }
            } catch (Throwable t) {
                log.error("Gemini stream unexpected error: {}", t.getMessage(), t);
                onError.accept(t);
                return;
            }
        }
        onError.accept(new IllegalStateException("Gemini stream failed after " + MAX_RETRIES + " retries", lastException));
    }

    private String bufferSseJson(InputStream bodyStream) throws IOException {
        if (bodyStream == null) {
            throw new IllegalStateException("Gemini studio generation returned null body");
        }
        StringBuilder buffer = new StringBuilder();
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(bodyStream, StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                String trimmed = line.trim();
                if (!trimmed.startsWith("data:")) {
                    continue;
                }
                String json = trimmed.substring(5).trim();
                if (json.isEmpty() || "[DONE]".equals(json)) {
                    continue;
                }
                JsonNode root = objectMapper.readTree(json);
                String blockReason = root.path("promptFeedback").path("blockReason").asText("");
                if (!blockReason.isEmpty()) {
                    throw new IllegalStateException("Gemini studio prompt blocked with reason=" + blockReason);
                }
                JsonNode candidates = root.path("candidates");
                if (candidates.isArray()) {
                    for (JsonNode candidate : candidates) {
                        String finishReason = candidate.path("finishReason").asText("");
                        if (!finishReason.isEmpty() && !"STOP".equalsIgnoreCase(finishReason)) {
                            throw new IllegalStateException("Gemini studio generation stopped with finishReason=" + finishReason);
                        }
                        JsonNode parts = candidate.path("content").path("parts");
                        if (parts.isArray()) {
                            for (JsonNode part : parts) {
                                if (part.has("text")) {
                                    String text = part.path("text").asText();
                                    if (text != null && !text.isEmpty()) {
                                        buffer.append(text);
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        return buffer.toString();
    }

    private void dispatchSseChunk(String json, Consumer<String> onChunk) throws JsonProcessingException {
        JsonNode root = objectMapper.readTree(json);
        JsonNode candidates = root.path("candidates");
        if (candidates.isArray()) {
            for (JsonNode candidate : candidates) {
                JsonNode parts = candidate.path("content").path("parts");
                if (parts.isArray()) {
                    for (JsonNode part : parts) {
                        if (part.has("text")) {
                            String text = part.path("text").asText();
                            if (text != null && !text.isEmpty()) {
                                onChunk.accept(text);
                            }
                        }
                    }
                }
            }
        }
    }

    private String doGenerate(String prompt) {
        Map<String, Object> response = clientSupport.generateContent(model, List.of(Map.of("text", prompt)), apiKey);
        return clientSupport.extractFirstCandidateText(response, "Gemini");
    }

    private static boolean isRetryableStatus(int status) {
        return status == 429 || status == 502 || status == 503 || status == 504;
    }

    private static byte[] readBodyBytes(InputStream stream) {
        if (stream == null) {
            return new byte[0];
        }
        try {
            return stream.readAllBytes();
        } catch (IOException e) {
            return new byte[0];
        }
    }

    private static void sleepBackoff(long delayMs, String interruptMessage) {
        if (delayMs <= 0) {
            return;
        }
        try {
            Thread.sleep(delayMs);
        } catch (InterruptedException ie) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(interruptMessage, ie);
        }
    }
}
