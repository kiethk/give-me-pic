package com.givemepic.backend.media.repository;

import com.givemepic.backend.media.entity.Media;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface MediaRepository extends JpaRepository<Media, UUID> {
    List<Media> findByUserIdOrderByCreatedAtDesc(UUID userId);

    List<Media> findByUserIdAndSubjectIdOrderByCreatedAtDesc(UUID userId, UUID subjectId);

    List<Media> findByIdInAndUserIdAndSubjectId(Collection<UUID> ids, UUID userId, UUID subjectId);

    List<Media> findTop20ByUserIdAndSubjectIdAndOcrStatusOrderByCreatedAtDesc(
            UUID userId, UUID subjectId, String ocrStatus);

    List<Media> findByIdInAndUserId(Collection<UUID> ids, UUID userId);

    List<Media> findByUserIdAndSubjectIdIsNullOrderByCreatedAtDesc(UUID userId);

    Optional<Media> findFirstByUserIdAndSubjectIdIsNotNullAndCreatedAtAfterOrderByCreatedAtDesc(
            UUID userId, Instant since);

    List<Media> findByUserId(UUID userId);

    List<Media> findByUserIdAndSubjectId(UUID userId, UUID subjectId);

    Optional<Media> findByUserIdAndClientUploadId(UUID userId, UUID clientUploadId);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = """
            UPDATE media_files
            SET ocr_status = 'processing',
                ocr_error = NULL,
                ocr_warning = NULL,
                updated_at = NOW()
            WHERE id = :mediaId
              AND ocr_status IN ('pending', 'failed')
            """, nativeQuery = true)
    int tryMarkProcessing(@Param("mediaId") UUID mediaId);

    @Query(value = """
            SELECT * FROM media_files
            WHERE (ocr_status = 'pending'
                   AND updated_at < :pendingCutoff
                   AND ocr_retry_count < :maxRetries)
               OR (ocr_status = 'processing'
                   AND updated_at < :processingCutoff)
               OR (ocr_status = 'failed'
                   AND ocr_retry_count < :maxRetries
                   AND updated_at < (CAST(:now AS timestamptz) - make_interval(secs => CAST(:failedBackoffSeconds AS double precision) * (ocr_retry_count + 1)))
                   AND COALESCE(TRIM(ocr_error), '') NOT IN (:nonTransientErrors))
               OR (ocr_status = 'completed'
                   AND ocr_warning LIKE 'Vision extraction failed%'
                   AND ocr_retry_count < :maxRetries
                   AND updated_at < (CAST(:now AS timestamptz) - make_interval(secs => CAST(:failedBackoffSeconds AS double precision) * (ocr_retry_count + 1))))
            ORDER BY ocr_retry_count ASC, updated_at DESC
            LIMIT :limit
            """, nativeQuery = true)
    List<Media> findOcrRecoveryCandidates(
            @Param("now") Instant now,
            @Param("pendingCutoff") Instant pendingCutoff,
            @Param("processingCutoff") Instant processingCutoff,
            @Param("failedBackoffSeconds") long failedBackoffSeconds,
            @Param("nonTransientErrors") Collection<String> nonTransientErrors,
            @Param("maxRetries") int maxRetries,
            @Param("limit") int limit);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = """
            UPDATE media_files
            SET ocr_status = 'pending',
                ocr_error = NULL,
                ocr_warning = NULL,
                embedding_status = 'pending',
                embedding_error = NULL,
                ocr_retry_count = ocr_retry_count + 1,
                updated_at = NOW()
            WHERE id = :mediaId
              AND ocr_status = 'completed'
              AND ocr_warning LIKE 'Vision extraction failed%'
              AND updated_at < :expectedUpdatedBefore
            """, nativeQuery = true)
    int tryClaimDegradedOcrRecovery(
            @Param("mediaId") UUID mediaId,
            @Param("expectedUpdatedBefore") Instant expectedUpdatedBefore);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = """
            UPDATE media_files
            SET ocr_status = 'pending',
                ocr_error = NULL,
                ocr_retry_count = ocr_retry_count + 1,
                updated_at = NOW()
            WHERE id = :mediaId
              AND ocr_status = :expectedStatus
              AND updated_at < :expectedUpdatedBefore
            """, nativeQuery = true)
    int tryClaimOcrRecovery(
            @Param("mediaId") UUID mediaId,
            @Param("expectedStatus") String expectedStatus,
            @Param("expectedUpdatedBefore") Instant expectedUpdatedBefore);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = """
            UPDATE media_files
            SET ocr_status = 'failed',
                ocr_error = :errorMessage,
                updated_at = NOW()
            WHERE id = :mediaId
              AND ocr_status = 'processing'
              AND updated_at < :processingCutoff
            """, nativeQuery = true)
    int markStaleOcrProcessingFailed(
            @Param("mediaId") UUID mediaId,
            @Param("processingCutoff") Instant processingCutoff,
            @Param("errorMessage") String errorMessage);

    @Query(value = """
            SELECT * FROM media_files
            WHERE ocr_status = 'completed'
              AND NOT (COALESCE(ocr_warning, '') LIKE 'Vision extraction failed%' AND ocr_retry_count < :maxRetries)
              AND ((embedding_status = 'pending'
                    AND updated_at < :pendingCutoff
                    AND embedding_retry_count < :maxRetries)
                OR (embedding_status = 'processing'
                    AND updated_at < :processingCutoff)
                OR (embedding_status = 'failed'
                    AND embedding_retry_count < :maxRetries
                    AND updated_at < (CAST(:now AS timestamptz) - make_interval(secs => CAST(:failedBackoffSeconds AS double precision) * (embedding_retry_count + 1)))))
            ORDER BY embedding_retry_count ASC, updated_at DESC
            LIMIT :limit
            """, nativeQuery = true)
    List<Media> findEmbeddingRecoveryCandidates(
            @Param("now") Instant now,
            @Param("pendingCutoff") Instant pendingCutoff,
            @Param("processingCutoff") Instant processingCutoff,
            @Param("failedBackoffSeconds") long failedBackoffSeconds,
            @Param("maxRetries") int maxRetries,
            @Param("limit") int limit);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = """
            UPDATE media_files
            SET embedding_status = 'processing',
                embedding_error = NULL,
                embedding_retry_count = embedding_retry_count + 1,
                updated_at = NOW()
            WHERE id = :mediaId
              AND ocr_status = 'completed'
              AND embedding_status = :expectedStatus
              AND updated_at < :expectedUpdatedBefore
            """, nativeQuery = true)
    int tryClaimEmbeddingRecovery(
            @Param("mediaId") UUID mediaId,
            @Param("expectedStatus") String expectedStatus,
            @Param("expectedUpdatedBefore") Instant expectedUpdatedBefore);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = """
            UPDATE media_files
            SET embedding_status = 'failed',
                embedding_error = :errorMessage,
                updated_at = NOW()
            WHERE id = :mediaId
              AND ocr_status = 'completed'
              AND embedding_status = 'processing'
              AND updated_at < :processingCutoff
            """, nativeQuery = true)
    int markStaleEmbeddingProcessingFailed(
            @Param("mediaId") UUID mediaId,
            @Param("processingCutoff") Instant processingCutoff,
            @Param("errorMessage") String errorMessage);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = """
            UPDATE media_files
            SET embedding_status = 'completed',
                embedding_error = NULL,
                embedding_retry_count = 0,
                updated_at = NOW()
            WHERE id = :mediaId
            """, nativeQuery = true)
    int markEmbeddingCompleted(@Param("mediaId") UUID mediaId);
}
