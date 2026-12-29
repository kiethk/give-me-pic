package com.givemepic.backend.media.service;

import com.givemepic.backend.common.observability.RequestIdFilter;
import com.givemepic.backend.media.entity.Media;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;
import java.util.UUID;

@Service
public class IngestionServiceClient {

    public static final String INGESTION_SECRET_HEADER = "X-Ingestion-Secret";

    private final RestClient restClient;
    private final String baseUrl;
    private final String secret;
    private final long pollIntervalMs;
    private final long pollTimeoutMs;

    @Autowired
    public IngestionServiceClient(
            RestClient.Builder restClientBuilder,
            @Value("${app.ingestion.base-url:}") String baseUrl,
            @Value("${app.ingestion.secret:}") String secret,
            @Value("${app.ingestion.poll-interval-ms:1000}") long pollIntervalMs,
            @Value("${app.ingestion.poll-timeout-seconds:600}") long pollTimeoutSeconds) {
        String normalized = normalizeBaseUrl(baseUrl);
        this.baseUrl = normalized;
        this.secret = secret != null ? secret.trim() : "";
        this.pollIntervalMs = Math.max(10L, pollIntervalMs);
        this.pollTimeoutMs = Math.max(1_000L, pollTimeoutSeconds * 1_000L);
        RestClient.Builder configuredBuilder = restClientBuilder.clone()
                .requestFactory(http11RequestFactory());
        this.restClient = normalized.isEmpty()
                ? configuredBuilder.build()
                : configuredBuilder.baseUrl(normalized).build();
    }

    private static JdkClientHttpRequestFactory http11RequestFactory() {
        HttpClient httpClient = HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(Duration.ofSeconds(10))
                .build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(httpClient);
        factory.setReadTimeout(Duration.ofSeconds(30));
        return factory;
    }

    IngestionServiceClient(RestClient restClient, String baseUrl, String secret, long pollIntervalMs, long pollTimeoutMs) {
        this.restClient = restClient;
        this.baseUrl = normalizeBaseUrl(baseUrl);
        this.secret = secret != null ? secret.trim() : "";
        this.pollIntervalMs = Math.max(1L, pollIntervalMs);
        this.pollTimeoutMs = Math.max(100L, pollTimeoutMs);
    }

    public boolean isConfigured() {
        return !baseUrl.isEmpty();
    }

    public IngestionOutcome ingest(Media media, String downloadUrl, int maxPages, int maxWords) {
        if (!isConfigured()) {
            throw new IllegalStateException("Document ingestion service is not configured");
        }

        CreateJobRequest request = new CreateJobRequest(
                media.getId(),
                media.getUserId(),
                media.getSourceType() != null ? media.getSourceType() : "image",
                media.getFileName(),
                downloadUrl,
                maxPages,
                maxWords
        );

        CreateJobResponse created = restClient.post()
                .uri("/v1/jobs")
                .headers(this::applyHeaders)
                .contentType(MediaType.APPLICATION_JSON)
                .body(request)
                .retrieve()
                .body(CreateJobResponse.class);

        if (created == null || created.jobId() == null || created.jobId().isBlank()) {
            throw new IllegalStateException("Ingestion service did not return a job ID");
        }

        long deadlineNanos = System.nanoTime() + pollTimeoutMs * 1_000_000L;
        long currentSleepMs = pollIntervalMs;

        while (true) {
            JobStatusResponse statusResponse = restClient.get()
                    .uri("/v1/jobs/{jobId}", created.jobId())
                    .headers(this::applyHeaders)
                    .retrieve()
                    .body(JobStatusResponse.class);

            if (statusResponse != null) {
                String status = statusResponse.status();
                if ("completed".equalsIgnoreCase(status)) {
                    if (statusResponse.result() == null) {
                        throw new IllegalStateException("Ingestion job completed without a result");
                    }
                    return statusResponse.result();
                }
                if ("failed".equalsIgnoreCase(status)) {
                    throw new IllegalStateException("Document ingestion job failed");
                }
            }

            if (System.nanoTime() >= deadlineNanos) {
                throw new IllegalStateException("Document processing timed out");
            }

            try {
                Thread.sleep(currentSleepMs);
            } catch (InterruptedException ie) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException("Ingestion polling interrupted", ie);
            }
            currentSleepMs = Math.min(5_000L, (long) (currentSleepMs * 1.5));
        }
    }

    private void applyHeaders(HttpHeaders headers) {
        if (!secret.isEmpty()) {
            headers.set(INGESTION_SECRET_HEADER, secret);
        }
        String requestId = MDC.get(RequestIdFilter.MDC_KEY);
        if (requestId != null && !requestId.isBlank()) {
            headers.set(RequestIdFilter.REQUEST_ID_HEADER, requestId);
        }
    }

    private static String normalizeBaseUrl(String raw) {
        if (raw == null || raw.isBlank()) {
            return "";
        }
        String trimmed = raw.trim();
        return trimmed.endsWith("/") ? trimmed.substring(0, trimmed.length() - 1) : trimmed;
    }

    public record CreateJobRequest(
            UUID mediaId,
            UUID userId,
            String sourceType,
            String fileName,
            String downloadUrl,
            int maxPages,
            int maxWords
    ) {}

    public record CreateJobResponse(String jobId) {}

    public record JobStatusResponse(
            String jobId,
            String status,
            Integer processedPages,
            Integer totalPages,
            IngestionOutcome result,
            String error
    ) {}

    public record IngestionOutcome(
            String engine,
            int totalPageCount,
            int processedPageCount,
            boolean truncated,
            String partialWarning,
            Float averageConfidence,
            String fullMarkdown,
            List<IngestionBlockItem> blocks
    ) {}

    public record IngestionBlockItem(
            int pageNumber,
            int blockIndex,
            String blockType,
            List<Double> bbox,
            String contentMarkdown,
            String ocrEngine,
            Float confidence,
            String croppedStoragePath
    ) {}
}
