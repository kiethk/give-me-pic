package com.givemepic.backend.media.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.givemepic.backend.common.ai.GeminiClientSupport;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;

@Service
public class GeminiLlmProvider implements LlmProvider {

    private static final Logger log = LoggerFactory.getLogger(GeminiLlmProvider.class);

    private static final int MAX_RETRIES = 3;
    private static final long BASE_DELAY_MS = 1_000L;

    private final GeminiClientSupport clientSupport;
    private final String apiKey;
    private final String model;
    private final ObjectMapper objectMapper;

    @Autowired
    public GeminiLlmProvider(
            GeminiClientSupport clientSupport,
            @Value("${app.chat.gemini-api-key:}") String apiKey,
            @Value("${app.chat.model:gemini-3.1-flash-lite}") String model) {
        this(clientSupport, apiKey, model, new ObjectMapper());
    }

    GeminiLlmProvider(RestClient restClient, String apiKey, String model) {
        this(GeminiClientSupport.forStudio(restClient, apiKey), apiKey, model, new ObjectMapper());
    }

    GeminiLlmProvider(RestClient restClient, String apiKey, String model, ObjectMapper objectMapper) {
        this(GeminiClientSupport.forStudio(restClient, apiKey), apiKey, model, objectMapper);
    }

    GeminiLlmProvider(GeminiClientSupport clientSupport, String apiKey, String model, ObjectMapper objectMapper) {
        this.clientSupport = clientSupport;
        this.apiKey = apiKey;
        this.model = model;
        this.objectMapper = objectMapper != null ? objectMapper : new ObjectMapper();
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
                if (status != 429 && status != 503 && status != 502 && status != 504) {
                    throw e;
                }
                lastException = e;
                long delayMs = clientSupport.resolveRetryDelayMs(e, attempt, BASE_DELAY_MS);
                log.warn("Gemini chat HTTP {} (attempt {}/{}), retrying in {}ms", status, attempt + 1, MAX_RETRIES, delayMs);
                try {
                    Thread.sleep(delayMs);
                } catch (InterruptedException ie) {
                    Thread.currentThread().interrupt();
                    throw new IllegalStateException("Chat completion interrupted during backoff", ie);
                }
            }
        }
        throw new IllegalStateException("Gemini chat failed after " + MAX_RETRIES + " retries", lastException);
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
                                throw new HttpClientErrorException(response.getStatusCode(), response.getStatusText());
                            }
                            try (BufferedReader reader = new BufferedReader(
                                    new InputStreamReader(response.getBody(), StandardCharsets.UTF_8))) {
                                String line;
                                while ((line = reader.readLine()) != null) {
                                    line = line.trim();
                                    if (line.startsWith("data:")) {
                                        String json = line.substring(5).trim();
                                        if (!json.isEmpty()) {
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
                if (status != 429 && status != 503 && status != 502 && status != 504) {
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
}