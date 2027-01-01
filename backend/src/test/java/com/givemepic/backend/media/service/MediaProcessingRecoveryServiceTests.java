package com.givemepic.backend.media.service;

import com.givemepic.backend.media.entity.DocumentChunk;
import com.givemepic.backend.media.entity.Media;
import com.givemepic.backend.media.entity.OcrResult;
import com.givemepic.backend.media.repository.DocumentChunkRepository;
import com.givemepic.backend.media.repository.MediaRepository;
import com.givemepic.backend.media.repository.OcrResultRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.Executor;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class MediaProcessingRecoveryServiceTests {

    @Mock
    private MediaRepository mediaRepository;
    @Mock
    private OcrTransactionService ocrTransactionService;
    @Mock
    private OcrResultRepository ocrResultRepository;
    @Mock
    private DocumentChunkRepository documentChunkRepository;
    @Mock
    private ChunkingService chunkingService;
    @Mock
    private EmbeddingService embeddingService;
    @Mock
    private TransactionTemplate transactionTemplate;

    private final Executor directExecutor = Runnable::run;
    private MediaProcessingRecoveryService service;

    @BeforeEach
    void setUp() {
        service = new MediaProcessingRecoveryService(
                mediaRepository,
                ocrTransactionService,
                ocrResultRepository,
                documentChunkRepository,
                chunkingService,
                embeddingService,
                transactionTemplate,
                directExecutor
        );
        ReflectionTestUtils.setField(service, "enabled", true);
        ReflectionTestUtils.setField(service, "maxRetries", 3);
        ReflectionTestUtils.setField(service, "stalePendingSeconds", 120L);
        ReflectionTestUtils.setField(service, "staleProcessingSeconds", 600L);
        ReflectionTestUtils.setField(service, "failedBackoffSeconds", 120L);
        ReflectionTestUtils.setField(service, "batchSize", 5);

        lenient().when(transactionTemplate.execute(any())).thenAnswer(inv -> {
            TransactionCallback<?> cb = inv.getArgument(0);
            return cb.doInTransaction((TransactionStatus) null);
        });
    }

    @Test
    void recoversStalePendingAndProcessingAndSkipsNonTransientFailures() {
        UUID pendingId = UUID.randomUUID();
        UUID processingId = UUID.randomUUID();
        UUID maxedOutId = UUID.randomUUID();
        UUID emptyOcrId = UUID.randomUUID();
        UUID backoffId = UUID.randomUUID();

        Media pending = Media.builder().id(pendingId).ocrStatus("pending").ocrRetryCount(0)
                .updatedAt(Instant.now().minusSeconds(300)).build();
        Media processing = Media.builder().id(processingId).ocrStatus("processing").ocrRetryCount(1)
                .updatedAt(Instant.now().minusSeconds(900)).build();
        Media maxedOut = Media.builder().id(maxedOutId).ocrStatus("processing").ocrRetryCount(3)
                .updatedAt(Instant.now().minusSeconds(900)).build();
        Media emptyOcr = Media.builder().id(emptyOcrId).ocrStatus("failed").ocrRetryCount(0)
                .ocrError(OcrTransactionService.EMPTY_OCR_ERROR_MESSAGE)
                .updatedAt(Instant.now().minusSeconds(600)).build();
        Media backoff = Media.builder().id(backoffId).ocrStatus("failed").ocrRetryCount(2)
                .ocrError("Network timeout")
                .updatedAt(Instant.now().minusSeconds(180)).build(); // needs 120 * 3 = 360s

        when(mediaRepository.findOcrRecoveryCandidates(any(), any(), any(), eq(120L), any(), eq(3), eq(5)))
                .thenReturn(List.of(pending, processing, maxedOut, emptyOcr, backoff));
        when(mediaRepository.findEmbeddingRecoveryCandidates(any(), any(), any(), eq(120L), anyInt(), anyInt()))
                .thenReturn(List.of());

        when(mediaRepository.tryClaimOcrRecovery(eq(pendingId), eq("pending"), any())).thenReturn(1);
        when(mediaRepository.tryClaimOcrRecovery(eq(processingId), eq("processing"), any())).thenReturn(1);
        when(mediaRepository.markStaleOcrProcessingFailed(eq(maxedOutId), any(), eq(MediaProcessingRecoveryService.OCR_TIMEOUT_ERROR)))
                .thenReturn(1);

        MediaProcessingRecoveryService.RecoverySummary summary = service.recoverStuckAndFailedMedia();

        assertThat(summary.ocrDispatched()).isEqualTo(2);
        assertThat(summary.ocrMarkedFailed()).isEqualTo(1);
        verify(ocrTransactionService).process(pendingId);
        verify(ocrTransactionService).process(processingId);
        verify(ocrTransactionService, never()).process(maxedOutId);
        verify(ocrTransactionService, never()).process(emptyOcrId);
        verify(ocrTransactionService, never()).process(backoffId);
    }

    @Test
    void recoversTransientFailedOcrAfterLinearBackoff() {
        UUID failedId = UUID.randomUUID();
        Media failed = Media.builder().id(failedId).ocrStatus("failed").ocrRetryCount(1)
                .ocrError("Ingestion 503")
                .updatedAt(Instant.now().minusSeconds(300)).build(); // needs 120 * 2 = 240s

        when(mediaRepository.findOcrRecoveryCandidates(any(), any(), any(), eq(120L), any(), eq(3), eq(5)))
                .thenReturn(List.of(failed));
        when(mediaRepository.findEmbeddingRecoveryCandidates(any(), any(), any(), anyLong(), anyInt(), anyInt()))
                .thenReturn(List.of());
        when(mediaRepository.tryClaimOcrRecovery(eq(failedId), eq("failed"), any())).thenReturn(1);

        MediaProcessingRecoveryService.RecoverySummary summary = service.recoverStuckAndFailedMedia();

        assertThat(summary.ocrDispatched()).isEqualTo(1);
        verify(ocrTransactionService).process(failedId);
    }

    @Test
    void recoversDegradedVisionFallbackOcrAfterLinearBackoff() {
        UUID degradedId = UUID.randomUUID();
        Media degraded = Media.builder().id(degradedId)
                .ocrStatus("completed")
                .ocrWarning("Vision extraction failed; fell back to local OCR")
                .ocrRetryCount(0)
                .updatedAt(Instant.now().minusSeconds(180)).build();

        when(mediaRepository.findOcrRecoveryCandidates(any(), any(), any(), eq(120L), any(), eq(3), eq(5)))
                .thenReturn(List.of(degraded));
        when(mediaRepository.findEmbeddingRecoveryCandidates(any(), any(), any(), anyLong(), anyInt(), anyInt()))
                .thenReturn(List.of());
        when(mediaRepository.tryClaimDegradedOcrRecovery(eq(degradedId), any())).thenReturn(1);

        MediaProcessingRecoveryService.RecoverySummary summary = service.recoverStuckAndFailedMedia();

        assertThat(summary.ocrDispatched()).isEqualTo(1);
        verify(ocrTransactionService).process(degradedId);
    }

    @Test
    void recoversStuckPendingEmbeddingWithExistingChunksAndMissingChunks() {
        UUID withChunksId = UUID.randomUUID();
        UUID missingChunksId = UUID.randomUUID();
        UUID ocrResultId = UUID.randomUUID();

        Media withChunks = Media.builder().id(withChunksId).ocrStatus("completed").embeddingStatus("pending")
                .embeddingRetryCount(0).updatedAt(Instant.now().minusSeconds(300)).build();
        Media missingChunks = Media.builder().id(missingChunksId).ocrStatus("completed").embeddingStatus("pending")
                .embeddingRetryCount(0).updatedAt(Instant.now().minusSeconds(300)).build();

        when(mediaRepository.findOcrRecoveryCandidates(any(), any(), any(), anyLong(), any(), anyInt(), anyInt()))
                .thenReturn(List.of());
        when(mediaRepository.findEmbeddingRecoveryCandidates(any(), any(), any(), eq(120L), eq(3), eq(5)))
                .thenReturn(List.of(withChunks, missingChunks));
        when(mediaRepository.tryClaimEmbeddingRecovery(eq(withChunksId), eq("pending"), any())).thenReturn(1);
        when(mediaRepository.tryClaimEmbeddingRecovery(eq(missingChunksId), eq("pending"), any())).thenReturn(1);

        when(documentChunkRepository.findByMediaIdOrderByChunkIndexAsc(withChunksId))
                .thenReturn(List.of(DocumentChunk.builder().id(UUID.randomUUID()).mediaId(withChunksId).content("text").build()));
        when(documentChunkRepository.findByMediaIdOrderByChunkIndexAsc(missingChunksId))
                .thenReturn(List.of());
        when(ocrResultRepository.findByMediaId(missingChunksId))
                .thenReturn(Optional.of(OcrResult.builder().id(ocrResultId).mediaId(missingChunksId).rawText("raw").ocrEngine("local").build()));

        MediaProcessingRecoveryService.RecoverySummary summary = service.recoverStuckAndFailedMedia();

        assertThat(summary.embeddingDispatched()).isEqualTo(2);
        verify(embeddingService).embedMedia(withChunksId);
        verify(chunkingService).rechunkSync(missingChunksId, ocrResultId);
    }
}
