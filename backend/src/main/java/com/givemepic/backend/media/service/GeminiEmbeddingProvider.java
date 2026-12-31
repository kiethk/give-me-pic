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

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Service
public class GeminiEmbeddingProvider implements EmbeddingProvider {

    private static final Logger log = LoggerFactory.getLogger(GeminiEmbeddingProvider.class);

    private static final int MAX_RETRIES = 3;
    private static final int MAX_BATCH_SIZE = 100;
    private static final int FULL_NORMALIZED_DIMENSION = 3072;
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
                    throw e;
                }
                lastException = e;
                sleepForRetry(e, attempt, "embedding");
            }
        }
        throw new IllegalStateException("Gemini embedding failed with 429 after " + MAX_RETRIES + " retries", lastException);
    }

    @Override
    public List<List<Float>> embedBatch(List<String> texts) {
        if (!clientSupport.isConfigured(apiKey)) {
            throw new IllegalStateException(clientSupport.missingConfigMessage());
        }
        if (texts == null || texts.isEmpty()) {
            return List.of();
        }
        if (texts.size() == 1) {
            return List.of(embed(texts.get(0)));
        }

        List<List<Float>> results = new ArrayList<>(texts.size());
        for (int start = 0; start < texts.size(); start += MAX_BATCH_SIZE) {
            int end = Math.min(start + MAX_BATCH_SIZE, texts.size());
            List<String> subBatch = texts.subList(start, end);
            results.addAll(embedSubBatchWithRetry(subBatch));
        }
        return results;
    }

    static List<Float> l2Normalize(List<Float> vector) {
        double sumSquares = 0.0;
        for (Float v : vector) {
            if (v == null || !Float.isFinite(v)) {
                throw new IllegalStateException("Embedding vector contains non-finite value");
            }
            double d = v.doubleValue();
            sumSquares += d * d;
        }
        double norm = Math.sqrt(sumSquares);
        if (norm == 0.0 || !Double.isFinite(norm)) {
            throw new IllegalStateException("Embedding vector has zero or non-finite norm");
        }
        List<Float> normalized = new ArrayList<>(vector.size());
        for (Float v : vector) {
            normalized.add((float) (v.doubleValue() / norm));
        }
        return normalized;
    }

    private List<List<Float>> embedSubBatchWithRetry(List<String> subBatch) {
        HttpClientErrorException lastException = null;
        for (int attempt = 0; attempt < MAX_RETRIES; attempt++) {
            try {
                return doEmbedBatch(subBatch);
            } catch (HttpClientErrorException e) {
                if (e.getStatusCode().value() != 429) {
                    throw e;
                }
                lastException = e;
                sleepForRetry(e, attempt, "batch embedding");
            }
        }
        throw new IllegalStateException("Gemini batch embedding failed with 429 after " + MAX_RETRIES + " retries", lastException);
    }

    private void sleepForRetry(HttpClientErrorException e, int attempt, String label) {
        long delayMs = clientSupport.resolveRetryDelayMs(e, attempt, BASE_DELAY_MS);
        log.warn("Gemini {} 429 (attempt {}/{}), retrying in {}ms", label, attempt + 1, MAX_RETRIES, delayMs);
        try {
            Thread.sleep(delayMs);
        } catch (InterruptedException ie) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Embedding interrupted during backoff", ie);
        }
    }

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
        return parseAndNormalize(embedding);
    }

    @SuppressWarnings("unchecked")
    private List<List<Float>> doEmbedBatch(List<String> subBatch) {
        String qualifiedModel = model.startsWith("models/") ? model : "models/" + model;
        List<Map<String, Object>> requests = subBatch.stream()
                .map(text -> Map.<String, Object>of(
                        "model", qualifiedModel,
                        "content", Map.of("parts", List.of(Map.of("text", text))),
                        "outputDimensionality", outputDimensionality))
                .toList();

        Map<String, Object> response = clientSupport.client().post()
                .uri(uriBuilder -> clientSupport.buildModelUri(uriBuilder, model, "batchEmbedContents", null, apiKey))
                .headers(clientSupport::applyHeaders)
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("requests", requests))
                .retrieve()
                .body(Map.class);

        if (response == null || !(response.get("embeddings") instanceof List<?> rawEmbeddings)) {
            throw new IllegalStateException("Gemini batch embedding missing embeddings list");
        }
        if (rawEmbeddings.size() != subBatch.size()) {
            throw new IllegalStateException(
                    "Gemini batch embedding count mismatch: expected " + subBatch.size() + ", got " + rawEmbeddings.size());
        }

        List<List<Float>> out = new ArrayList<>(rawEmbeddings.size());
        for (Object item : rawEmbeddings) {
            if (!(item instanceof Map<?, ?> map)) {
                throw new IllegalStateException("Gemini batch embedding returned malformed item");
            }
            out.add(parseAndNormalize((Map<String, Object>) map));
        }
        return out;
    }

    @SuppressWarnings("unchecked")
    private List<Float> parseAndNormalize(Map<String, Object> embedding) {
        if (embedding == null || !(embedding.get("values") instanceof List<?> rawValues)) {
            throw new IllegalStateException("Gemini embedding missing values");
        }
        List<Number> values = (List<Number>) rawValues;
        if (values.size() != outputDimensionality) {
            throw new IllegalStateException("Invalid embedding dimension: " + values.size());
        }
        List<Float> floats = values.stream().map(Number::floatValue).toList();
        return outputDimensionality < FULL_NORMALIZED_DIMENSION ? l2Normalize(floats) : floats;
    }
}
