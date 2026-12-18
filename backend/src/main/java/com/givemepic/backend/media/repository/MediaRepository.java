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
                ocr_warning = NULL
            WHERE id = :mediaId
              AND ocr_status IN ('pending', 'failed')
            """, nativeQuery = true)
    int tryMarkProcessing(@Param("mediaId") UUID mediaId);
}
