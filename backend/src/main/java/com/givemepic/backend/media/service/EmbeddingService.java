package com.givemepic.backend.media.service;

import com.givemepic.backend.media.entity.DocumentChunk;
import com.givemepic.backend.media.event.ChunksCreatedEvent;
import com.givemepic.backend.media.repository.DocumentChunkRepository;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.client.HttpClientErrorException;

import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class EmbeddingService {

    private static final Logger log = LoggerFactory.getLogger(EmbeddingService.class);
    private static final int EMBED_BATCH_SIZE = 100;

    private final DocumentChunkRepository documentChunkRepository;
    private final EmbeddingProvider embeddingProvider;
    private final JdbcTemplate jdbcTemplate;

    @Async("ocrTaskExecutor")
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void handleChunksCreated(ChunksCreatedEvent event) {
        embedMedia(event.mediaId());
    }

    /**
     * Embeds all non-blank chunks for the given media in batches of up to 100.
     * On rate-limit (429) batch errors, fails the batch fast without triggering a
     * per-chunk retry storm. On other batch errors, falls back to per-chunk embedding.
     */
    public int embedMedia(UUID mediaId) {
        setMediaEmbeddingStatus(mediaId, "processing", null);

        List<DocumentChunk> chunks = documentChunkRepository.findByMediaIdOrderByChunkIndexAsc(mediaId)
                .stream()
                .filter(c -> c.getContent() != null && !c.getContent().isBlank())
                .toList();

        int successCount = 0;
        for (int start = 0; start < chunks.size(); start += EMBED_BATCH_SIZE) {
            int end = Math.min(start + EMBED_BATCH_SIZE, chunks.size());
            List<DocumentChunk> batch = chunks.subList(start, end);
            for (DocumentChunk chunk : batch) {
                setStatus(chunk.getId(), "processing", null);
            }

            try {
                List<String> texts = batch.stream().map(DocumentChunk::getContent).toList();
                List<List<Float>> vectors = embeddingProvider.embedBatch(texts);
                if (vectors.size() != batch.size()) {
                    throw new IllegalStateException("Embedding batch size mismatch");
                }
                for (int i = 0; i < batch.size(); i++) {
                    saveEmbedding(batch.get(i).getId(), vectors.get(i));
                    setStatus(batch.get(i).getId(), "completed", null);
                    successCount++;
                }
            } catch (Exception batchErr) {
                String msg = batchErr.getMessage() != null ? batchErr.getMessage() : batchErr.getClass().getSimpleName();
                if (isRateLimitError(batchErr, msg)) {
                    log.warn("Embedding batch rate-limited for media {} (skipping per-chunk fallback): {}", mediaId, msg);
                    for (DocumentChunk chunk : batch) {
                        setStatus(chunk.getId(), "failed", msg);
                    }
                    continue;
                }

                log.warn("Embedding batch failed for media {}, falling back per-chunk: {}", mediaId, msg);
                successCount += embedBatchIndividually(mediaId, batch);
            }
        }

        log.info("embedMedia({}): {}/{} chunks embedded successfully", mediaId, successCount, chunks.size());

        if (successCount == chunks.size()) {
            setMediaEmbeddingStatus(mediaId, "completed", null);
        } else {
            setMediaEmbeddingStatus(mediaId, "failed", "Some text chunks could not be processed");
        }

        return successCount;
    }

    private int embedBatchIndividually(UUID mediaId, List<DocumentChunk> batch) {
        int ok = 0;
        for (DocumentChunk chunk : batch) {
            try {
                List<Float> vector = embeddingProvider.embed(chunk.getContent());
                saveEmbedding(chunk.getId(), vector);
                setStatus(chunk.getId(), "completed", null);
                ok++;
            } catch (Exception e) {
                String errorMsg = e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName();
                log.warn("Embedding failed for chunk {} (media {}): {}", chunk.getId(), mediaId, errorMsg);
                setStatus(chunk.getId(), "failed", errorMsg);
            }
        }
        return ok;
    }

    private boolean isRateLimitError(Exception ex, String msg) {
        if (ex instanceof HttpClientErrorException http && http.getStatusCode().value() == 429) {
            return true;
        }
        if (ex.getCause() instanceof HttpClientErrorException http && http.getStatusCode().value() == 429) {
            return true;
        }
        return msg != null && msg.contains("429");
    }

    private void saveEmbedding(UUID chunkId, List<Float> vector) {
        String vectorLiteral = toVectorLiteral(vector);
        jdbcTemplate.update("""
                INSERT INTO chunk_embeddings (id, chunk_id, embedding, model_name, created_at)
                VALUES (gen_random_uuid(), ?, ?::vector, ?, NOW())
                ON CONFLICT (chunk_id) DO UPDATE SET embedding = EXCLUDED.embedding,
                    model_name = EXCLUDED.model_name
                """, chunkId, vectorLiteral, embeddingProvider.modelName());
    }

    private void setStatus(UUID chunkId, String status, String errorMsg) {
        jdbcTemplate.update(
                "UPDATE document_chunks SET embedding_status = ?, embedding_error = ? WHERE id = ?",
                status, errorMsg, chunkId);
    }

    private void setMediaEmbeddingStatus(UUID mediaId, String status, String errorMsg) {
        jdbcTemplate.update(
                """
                UPDATE media_files
                SET embedding_status = ?,
                    embedding_error = ?,
                    embedding_retry_count = CASE WHEN ? = 'completed' THEN 0 ELSE embedding_retry_count END,
                    updated_at = NOW()
                WHERE id = ?
                """,
                status, errorMsg, status, mediaId);
    }

    private String toVectorLiteral(List<Float> vector) {
        return vector.stream()
                .map(String::valueOf)
                .collect(Collectors.joining(",", "[", "]"));
    }
}
