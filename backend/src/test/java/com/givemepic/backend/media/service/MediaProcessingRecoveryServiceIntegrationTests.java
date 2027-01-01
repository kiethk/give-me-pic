package com.givemepic.backend.media.service;

import com.givemepic.backend.auth.entity.User;
import com.givemepic.backend.auth.repository.UserRepository;
import com.givemepic.backend.media.entity.Media;
import com.givemepic.backend.media.repository.MediaRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
class MediaProcessingRecoveryServiceIntegrationTests {

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private MediaRepository mediaRepository;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private TransactionTemplate transactionTemplate;

    private final List<UUID> createdUserIds = new ArrayList<>();

    @AfterEach
    void tearDown() {
        if (!createdUserIds.isEmpty()) {
            userRepository.deleteAllById(createdUserIds);
            createdUserIds.clear();
        }
    }

    @Test
    void recoveryQueriesSelectStaleRowsAndClaimAtomicallyAgainstPostgres() {
        User user = userRepository.save(User.builder()
                .email("media-recovery-" + UUID.randomUUID() + "@example.com")
                .passwordHash("hashed")
                .displayName("Recovery Test")
                .build());
        createdUserIds.add(user.getId());

        Media staleOcrPending = saveMedia(user.getId(), "pending", "pending");
        Media staleEmbedPending = saveMedia(user.getId(), "completed", "pending");
        Media degradedVision = saveMedia(user.getId(), "completed", "pending");
        degradedVision.setOcrWarning("Vision extraction failed; fell back to local OCR");
        mediaRepository.save(degradedVision);
        Media healthyCompleted = saveMedia(user.getId(), "completed", "completed");

        List<Media> nonTransientRows = new ArrayList<>();
        for (int i = 0; i < 5; i++) {
            Media skipped = saveMedia(user.getId(), "failed", "pending");
            skipped.setOcrError("Document ingestion service is not configured");
            nonTransientRows.add(mediaRepository.save(skipped));
        }

        Instant now = Instant.now();
        Instant oldTime = now.minusSeconds(240);
        Instant nonTransientTime = now.minusSeconds(180);
        jdbcTemplate.update(
                "UPDATE media_files SET updated_at = ? WHERE id IN (?, ?, ?, ?)",
                Timestamp.from(oldTime),
                staleOcrPending.getId(),
                staleEmbedPending.getId(),
                degradedVision.getId(),
                healthyCompleted.getId()
        );
        for (Media skipped : nonTransientRows) {
            jdbcTemplate.update(
                    "UPDATE media_files SET updated_at = ? WHERE id = ?",
                    Timestamp.from(nonTransientTime),
                    skipped.getId()
            );
        }

        Instant pendingCutoff = now.minusSeconds(120);
        Instant processingCutoff = now.minusSeconds(600);
        List<String> nonTransientErrors = List.of(
                OcrTransactionService.EMPTY_OCR_ERROR_MESSAGE,
                "Document ingestion service is not configured",
                "Could not download object from S3 Storage"
        );

        // Limit 5: non-transient rows must NOT starve valid pending or Vision-fallback rows
        List<Media> ocrCandidates = mediaRepository.findOcrRecoveryCandidates(
                now, pendingCutoff, processingCutoff, 120L, nonTransientErrors, 3, 5);
        assertThat(ocrCandidates).extracting(Media::getId)
                .contains(staleOcrPending.getId(), degradedVision.getId())
                .doesNotContain(staleEmbedPending.getId(), healthyCompleted.getId())
                .doesNotContainAnyElementsOf(nonTransientRows.stream().map(Media::getId).toList());

        Integer firstOcrClaim = transactionTemplate.execute(tx ->
                mediaRepository.tryClaimOcrRecovery(staleOcrPending.getId(), "pending", pendingCutoff));
        Integer secondOcrClaim = transactionTemplate.execute(tx ->
                mediaRepository.tryClaimOcrRecovery(staleOcrPending.getId(), "pending", pendingCutoff));
        assertThat(firstOcrClaim).isEqualTo(1);
        assertThat(secondOcrClaim).isEqualTo(0);

        Media afterOcrClaim = mediaRepository.findById(staleOcrPending.getId()).orElseThrow();
        assertThat(afterOcrClaim.getOcrRetryCount()).isEqualTo(1);
        assertThat(afterOcrClaim.getUpdatedAt()).isAfter(oldTime);

        // Embedding candidates must include healthy completed+pending, skip degraded row with retries left
        List<Media> embedCandidates = mediaRepository.findEmbeddingRecoveryCandidates(
                now, pendingCutoff, processingCutoff, 120L, 3, 5);
        assertThat(embedCandidates).extracting(Media::getId)
                .contains(staleEmbedPending.getId())
                .doesNotContain(staleOcrPending.getId(), degradedVision.getId(), healthyCompleted.getId());

        // Claiming degraded Vision-fallback OCR atomically resets status/warning/embedding and bumps retry count
        Integer firstDegradedClaim = transactionTemplate.execute(tx ->
                mediaRepository.tryClaimDegradedOcrRecovery(degradedVision.getId(), now.minusSeconds(120)));
        Integer secondDegradedClaim = transactionTemplate.execute(tx ->
                mediaRepository.tryClaimDegradedOcrRecovery(degradedVision.getId(), now.minusSeconds(120)));
        assertThat(firstDegradedClaim).isEqualTo(1);
        assertThat(secondDegradedClaim).isEqualTo(0);

        Media afterDegradedClaim = mediaRepository.findById(degradedVision.getId()).orElseThrow();
        assertThat(afterDegradedClaim.getOcrStatus()).isEqualTo("pending");
        assertThat(afterDegradedClaim.getOcrWarning()).isNull();
        assertThat(afterDegradedClaim.getEmbeddingStatus()).isEqualTo("pending");
        assertThat(afterDegradedClaim.getOcrRetryCount()).isEqualTo(1);

        // Once degraded row exhausts OCR retries, embedding recovery should pick it up
        jdbcTemplate.update(
                "UPDATE media_files SET ocr_status = 'completed', ocr_warning = 'Vision extraction failed; fell back to local OCR', ocr_retry_count = 3, updated_at = ? WHERE id = ?",
                Timestamp.from(oldTime),
                degradedVision.getId()
        );
        List<Media> embedAfterExhausted = mediaRepository.findEmbeddingRecoveryCandidates(
                now, pendingCutoff, processingCutoff, 120L, 3, 5);
        assertThat(embedAfterExhausted).extracting(Media::getId)
                .contains(degradedVision.getId());

        Integer firstEmbedClaim = transactionTemplate.execute(tx ->
                mediaRepository.tryClaimEmbeddingRecovery(staleEmbedPending.getId(), "pending", pendingCutoff));
        Integer secondEmbedClaim = transactionTemplate.execute(tx ->
                mediaRepository.tryClaimEmbeddingRecovery(staleEmbedPending.getId(), "pending", pendingCutoff));
        assertThat(firstEmbedClaim).isEqualTo(1);
        assertThat(secondEmbedClaim).isEqualTo(0);

        Media afterEmbedClaim = mediaRepository.findById(staleEmbedPending.getId()).orElseThrow();
        assertThat(afterEmbedClaim.getEmbeddingStatus()).isEqualTo("processing");
        assertThat(afterEmbedClaim.getEmbeddingRetryCount()).isEqualTo(1);

        Integer embedCompleted = transactionTemplate.execute(tx ->
                mediaRepository.markEmbeddingCompleted(staleEmbedPending.getId()));
        assertThat(embedCompleted).isEqualTo(1);
        Media afterEmbedDone = mediaRepository.findById(staleEmbedPending.getId()).orElseThrow();
        assertThat(afterEmbedDone.getEmbeddingStatus()).isEqualTo("completed");
        assertThat(afterEmbedDone.getEmbeddingRetryCount()).isEqualTo(0);
    }

    private Media saveMedia(UUID userId, String ocrStatus, String embeddingStatus) {
        return mediaRepository.save(Media.builder()
                .userId(userId)
                .sourceType("image")
                .fileName("note.jpg")
                .storedName("note.jpg")
                .contentType("image/jpeg")
                .sizeBytes(1024L)
                .storagePath("users/" + userId + "/unsorted/" + UUID.randomUUID() + ".jpg")
                .url("users/" + userId + "/unsorted/" + UUID.randomUUID() + ".jpg")
                .ocrStatus(ocrStatus)
                .embeddingStatus(embeddingStatus)
                .build());
    }
}
