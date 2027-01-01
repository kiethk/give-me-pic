package com.givemepic.backend.media.service;

import com.givemepic.backend.media.entity.DocumentChunk;
import com.givemepic.backend.media.entity.Media;
import com.givemepic.backend.media.entity.OcrResult;
import com.givemepic.backend.media.event.EmbeddingRetryRequestedEvent;
import com.givemepic.backend.media.repository.DocumentChunkRepository;
import com.givemepic.backend.media.repository.MediaRepository;
import com.givemepic.backend.media.repository.OcrResultRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.task.TaskRejectedException;
import org.springframework.scheduling.annotation.Async;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Executor;

@Service
public class MediaProcessingRecoveryService {

    private static final Logger log = LoggerFactory.getLogger(MediaProcessingRecoveryService.class);

    static final String OCR_TIMEOUT_ERROR = "Processing timed out. Please tap Retry.";
    static final String EMBEDDING_TIMEOUT_ERROR = "Indexing timed out. Please tap Retry.";
    static final String OCR_RESULT_MISSING_ERROR = "OCR result missing";

    private static final String VISION_FALLBACK_WARNING_PREFIX = "Vision extraction failed";

    private static final Set<String> NON_TRANSIENT_OCR_ERRORS = Set.of(
            OcrTransactionService.EMPTY_OCR_ERROR_MESSAGE,
            "Document ingestion service is not configured",
            "Could not download object from S3 Storage"
    );

    public record RecoverySummary(int ocrDispatched, int ocrMarkedFailed, int embeddingDispatched, int embeddingMarkedFailed) {
    }

    private final MediaRepository mediaRepository;
    private final OcrTransactionService ocrTransactionService;
    private final OcrResultRepository ocrResultRepository;
    private final DocumentChunkRepository documentChunkRepository;
    private final ChunkingService chunkingService;
    private final EmbeddingService embeddingService;
    private final TransactionTemplate transactionTemplate;
    private final Executor ocrTaskExecutor;

    @Value("${app.media.recovery.enabled:true}")
    private boolean enabled;

    @Value("${app.media.recovery.max-retries:3}")
    private int maxRetries;

    @Value("${app.media.recovery.stale-pending-seconds:120}")
    private long stalePendingSeconds;

    @Value("${app.media.recovery.stale-processing-seconds:600}")
    private long staleProcessingSeconds;

    @Value("${app.media.recovery.failed-backoff-seconds:120}")
    private long failedBackoffSeconds;

    @Value("${app.media.recovery.batch-size:10}")
    private int batchSize;

    public MediaProcessingRecoveryService(
            MediaRepository mediaRepository,
            OcrTransactionService ocrTransactionService,
            OcrResultRepository ocrResultRepository,
            DocumentChunkRepository documentChunkRepository,
            ChunkingService chunkingService,
            EmbeddingService embeddingService,
            TransactionTemplate transactionTemplate,
            @Qualifier("ocrTaskExecutor") Executor ocrTaskExecutor) {
        this.mediaRepository = mediaRepository;
        this.ocrTransactionService = ocrTransactionService;
        this.ocrResultRepository = ocrResultRepository;
        this.documentChunkRepository = documentChunkRepository;
        this.chunkingService = chunkingService;
        this.embeddingService = embeddingService;
        this.transactionTemplate = transactionTemplate;
        this.ocrTaskExecutor = ocrTaskExecutor;
    }

    @Scheduled(
            fixedDelayString = "${app.media.recovery.interval-ms:120000}",
            initialDelayString = "${app.media.recovery.initial-delay-ms:30000}")
    public void scheduledRecovery() {
        if (!enabled) {
            return;
        }
        RecoverySummary summary = recoverStuckAndFailedMedia();
        if (summary.ocrDispatched() > 0 || summary.ocrMarkedFailed() > 0
                || summary.embeddingDispatched() > 0 || summary.embeddingMarkedFailed() > 0) {
            log.info(
                    "Media recovery pass completed: ocrDispatched={}, ocrMarkedFailed={}, embeddingDispatched={}, embeddingMarkedFailed={}",
                    summary.ocrDispatched(),
                    summary.ocrMarkedFailed(),
                    summary.embeddingDispatched(),
                    summary.embeddingMarkedFailed());
        }
    }

    public RecoverySummary recoverStuckAndFailedMedia() {
        Instant now = Instant.now();
        Instant pendingCutoff = now.minusSeconds(stalePendingSeconds);
        Instant processingCutoff = now.minusSeconds(staleProcessingSeconds);

        int ocrDispatched = 0;
        int ocrMarkedFailed = 0;
        int embeddingDispatched = 0;
        int embeddingMarkedFailed = 0;

        List<Media> ocrCandidates = mediaRepository.findOcrRecoveryCandidates(
                now, pendingCutoff, processingCutoff, failedBackoffSeconds, NON_TRANSIENT_OCR_ERRORS, maxRetries, batchSize);
        for (Media media : ocrCandidates) {
            UUID mediaId = media.getId();
            String status = media.getOcrStatus();
            if ("processing".equals(status)) {
                if (media.getOcrRetryCount() >= maxRetries) {
                    Integer updated = transactionTemplate.execute(tx ->
                            mediaRepository.markStaleOcrProcessingFailed(mediaId, processingCutoff, OCR_TIMEOUT_ERROR));
                    if (updated != null && updated > 0) {
                        ocrMarkedFailed++;
                    }
                    continue;
                }
                if (claimOcr(mediaId, "processing", processingCutoff)) {
                    dispatch(() -> ocrTransactionService.process(mediaId), "OCR recovery", mediaId);
                    ocrDispatched++;
                }
            } else if ("pending".equals(status)) {
                if (claimOcr(mediaId, "pending", pendingCutoff)) {
                    dispatch(() -> ocrTransactionService.process(mediaId), "OCR recovery", mediaId);
                    ocrDispatched++;
                }
            } else if ("failed".equals(status)) {
                String error = media.getOcrError();
                if (error != null && NON_TRANSIENT_OCR_ERRORS.contains(error.trim())) {
                    continue;
                }
                Instant backoffCutoff = now.minusSeconds(failedBackoffSeconds * (long) (media.getOcrRetryCount() + 1));
                if (media.getUpdatedAt() != null && media.getUpdatedAt().isAfter(backoffCutoff)) {
                    continue;
                }
                if (claimOcr(mediaId, "failed", backoffCutoff)) {
                    dispatch(() -> ocrTransactionService.process(mediaId), "OCR retry recovery", mediaId);
                    ocrDispatched++;
                }
            } else if ("completed".equals(status)
                    && media.getOcrWarning() != null
                    && media.getOcrWarning().startsWith(VISION_FALLBACK_WARNING_PREFIX)) {
                Instant backoffCutoff = now.minusSeconds(failedBackoffSeconds * (long) (media.getOcrRetryCount() + 1));
                if (media.getUpdatedAt() != null && media.getUpdatedAt().isAfter(backoffCutoff)) {
                    continue;
                }
                if (claimDegradedOcr(mediaId, backoffCutoff)) {
                    dispatch(() -> ocrTransactionService.process(mediaId), "degraded OCR retry recovery", mediaId);
                    ocrDispatched++;
                }
            }
        }

        List<Media> embeddingCandidates = mediaRepository.findEmbeddingRecoveryCandidates(
                now, pendingCutoff, processingCutoff, failedBackoffSeconds, maxRetries, batchSize);
        for (Media media : embeddingCandidates) {
            UUID mediaId = media.getId();
            String status = media.getEmbeddingStatus();
            if ("processing".equals(status)) {
                if (media.getEmbeddingRetryCount() >= maxRetries) {
                    Integer updated = transactionTemplate.execute(tx ->
                            mediaRepository.markStaleEmbeddingProcessingFailed(
                                    mediaId, processingCutoff, EMBEDDING_TIMEOUT_ERROR));
                    if (updated != null && updated > 0) {
                        embeddingMarkedFailed++;
                    }
                    continue;
                }
                if (claimEmbedding(mediaId, "processing", processingCutoff)) {
                    dispatch(() -> runEmbeddingRecovery(mediaId), "embedding recovery", mediaId);
                    embeddingDispatched++;
                }
            } else if ("pending".equals(status)) {
                if (claimEmbedding(mediaId, "pending", pendingCutoff)) {
                    dispatch(() -> runEmbeddingRecovery(mediaId), "embedding recovery", mediaId);
                    embeddingDispatched++;
                }
            } else if ("failed".equals(status)) {
                Instant backoffCutoff = now.minusSeconds(failedBackoffSeconds * (long) (media.getEmbeddingRetryCount() + 1));
                if (media.getUpdatedAt() != null && media.getUpdatedAt().isAfter(backoffCutoff)) {
                    continue;
                }
                if (claimEmbedding(mediaId, "failed", backoffCutoff)) {
                    dispatch(() -> runEmbeddingRecovery(mediaId), "embedding retry recovery", mediaId);
                    embeddingDispatched++;
                }
            }
        }

        return new RecoverySummary(ocrDispatched, ocrMarkedFailed, embeddingDispatched, embeddingMarkedFailed);
    }

    @Async("ocrTaskExecutor")
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void handleEmbeddingRetryRequested(EmbeddingRetryRequestedEvent event) {
        runEmbeddingRecovery(event.mediaId());
    }

    void runEmbeddingRecovery(UUID mediaId) {
        try {
            List<DocumentChunk> chunks = documentChunkRepository.findByMediaIdOrderByChunkIndexAsc(mediaId);
            if (chunks != null && !chunks.isEmpty()) {
                embeddingService.embedMedia(mediaId);
                return;
            }
            Optional<OcrResult> ocrResult = ocrResultRepository.findByMediaId(mediaId);
            if (ocrResult.isPresent()) {
                chunkingService.rechunkSync(mediaId, ocrResult.get().getId());
                return;
            }
            transactionTemplate.execute(tx -> {
                mediaRepository.findById(mediaId).ifPresent(media -> {
                    media.setEmbeddingStatus("failed");
                    media.setEmbeddingError(OCR_RESULT_MISSING_ERROR);
                    mediaRepository.save(media);
                });
                return null;
            });
        } catch (Exception ex) {
            log.error("Embedding recovery failed for media {}: {}", mediaId, ex.getMessage(), ex);
            transactionTemplate.execute(tx -> {
                mediaRepository.findById(mediaId).ifPresent(media -> {
                    media.setEmbeddingStatus("failed");
                    media.setEmbeddingError("Some text chunks could not be processed");
                    mediaRepository.save(media);
                });
                return null;
            });
        }
    }

    private boolean claimOcr(UUID mediaId, String expectedStatus, Instant expectedUpdatedBefore) {
        Integer claimed = transactionTemplate.execute(tx ->
                mediaRepository.tryClaimOcrRecovery(mediaId, expectedStatus, expectedUpdatedBefore));
        return claimed != null && claimed > 0;
    }

    private boolean claimDegradedOcr(UUID mediaId, Instant expectedUpdatedBefore) {
        Integer claimed = transactionTemplate.execute(tx ->
                mediaRepository.tryClaimDegradedOcrRecovery(mediaId, expectedUpdatedBefore));
        return claimed != null && claimed > 0;
    }

    private boolean claimEmbedding(UUID mediaId, String expectedStatus, Instant expectedUpdatedBefore) {
        Integer claimed = transactionTemplate.execute(tx ->
                mediaRepository.tryClaimEmbeddingRecovery(mediaId, expectedStatus, expectedUpdatedBefore));
        return claimed != null && claimed > 0;
    }

    private void dispatch(Runnable task, String label, UUID mediaId) {
        try {
            ocrTaskExecutor.execute(task);
        } catch (TaskRejectedException ex) {
            log.warn("Task executor rejected {} for media {}: {}", label, mediaId, ex.getMessage());
        }
    }
}
