package com.givemepic.backend.media.service;

import com.givemepic.backend.common.ai.GeminiClientSupport;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;

import java.util.List;
import java.util.Map;

@Service
public class GeminiEmbeddingProvider implements EmbeddingProvider {

    private static final Logger log = LoggerFactory.getLogger(GeminiEmbeddingProvider.class);

    private static final int MAX_RETRIES = 3;
    private static final long BASE_DELAY_MS = 1_000L;

    private final GeminiClientSupport clientSupport;
    private final String apiKey;
    private final String model;
    private final int outputDimensionality;

    @Autowired
    public GeminiEmbeddingProvider(
            GeminiClientSupport clientSupport,
            @Value("${app.embedding.gemini-api-key:}") String apiKey,
            @Value("${app.embedding.model:gemini-embedding-001}") String model,
            @Value("${app.embedding.output-dimensionality:768}") int outputDimensionality) {
        this.clientSupport = clientSupport;
        this.apiKey = apiKey;
        this.model = model;
        this.outputDimensionality = outputDimensionality;
    }

    GeminiEmbeddingProvider(RestClient restClient, String apiKey, String model, int outputDimensionality) {
        this(GeminiClientSupport.forStudio(restClient, apiKey), apiKey, model, outputDimensionality);
    }

    @Override
    public String modelName() {
        return model;
    }

    @Override
    @SuppressWarnings("unchecked")
    public List<Float> embed(String text) {
        if (!clientSupport.isConfigured(apiKey)) {
            throw new IllegalStateException(clientSupport.missingConfigMessage());
        }

        HttpClientErrorException lastException = null;
        for (int attempt = 0; attempt < MAX_RETRIES; attempt++) {
            try {
                return doEmbed(text);
            } catch (HttpClientErrorException e) {
                if (e.getStatusCode().value() != 429) {
                    // Non-rate-limit error — do not retry, throw immediately
                    throw e;
                }
                lastException = e;
                long delayMs = clientSupport.resolveRetryDelayMs(e, attempt, BASE_DELAY_MS);
                log.warn("Gemini embedding 429 (attempt {}/{}), retrying in {}ms", attempt + 1, MAX_RETRIES, delayMs);
                try {
                    Thread.sleep(delayMs);
                } catch (InterruptedException ie) {
                    Thread.currentThread().interrupt();
                    throw new IllegalStateException("Embedding interrupted during backoff", ie);
                }
            }
        }
        throw new IllegalStateException("Gemini embedding failed with 429 after " + MAX_RETRIES + " retries", lastException);
    }

    // ---------------------------------------------------------------------------
    // Helpers
    // ---------------------------------------------------------------------------

    @SuppressWarnings("unchecked")
    private List<Float> doEmbed(String text) {
        Map<String, Object> response = clientSupport.client().post()
                .uri(uriBuilder -> clientSupport.buildModelUri(uriBuilder, model, "embedContent", null, apiKey))
                .headers(clientSupport::applyHeaders)
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of(
                        "content", Map.of("parts", List.of(Map.of("text", text))),
                        "outputDimensionality", outputDimensionality))
                .retrieve()
                .body(Map.class);

        if (response == null) {
            throw new IllegalStateException("Embedding provider returned empty response");
        }
        Map<String, Object> embedding = (Map<String, Object>) response.get("embedding");
        if (embedding == null || !(embedding.get("values") instanceof List<?> rawValues)) {
            throw new IllegalStateException("Gemini embedding missing values: " + response);
        }
        List<Number> values = (List<Number>) rawValues;
        if (values.size() != outputDimensionality) {
            throw new IllegalStateException("Invalid embedding dimension: " + values.size());
        }
        return values.stream().map(Number::floatValue).toList();
    }
}
