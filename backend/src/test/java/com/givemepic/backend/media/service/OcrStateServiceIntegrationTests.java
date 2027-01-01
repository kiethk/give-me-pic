package com.givemepic.backend.media.service;

import com.givemepic.backend.auth.entity.User;
import com.givemepic.backend.auth.repository.UserRepository;
import com.givemepic.backend.media.entity.Media;
import com.givemepic.backend.media.entity.MediaBlock;
import com.givemepic.backend.media.repository.MediaBlockRepository;
import com.givemepic.backend.media.repository.MediaRepository;
import com.givemepic.backend.media.storage.ObjectStorageService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;

@SpringBootTest
class OcrStateServiceIntegrationTests {

    @Autowired
    private OcrStateService ocrStateService;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private MediaRepository mediaRepository;

    @Autowired
    private MediaBlockRepository mediaBlockRepository;

    @MockitoBean
    private ObjectStorageService objectStorageService;

    @MockitoBean
    private ChunkingService chunkingService;

    private final List<UUID> createdUserIds = new ArrayList<>();

    @AfterEach
    void tearDown() {
        if (!createdUserIds.isEmpty()) {
            userRepository.deleteAllById(createdUserIds);
            createdUserIds.clear();
        }
    }

    @Test
    void tryMarkProcessingAtomicCasAndPersistSuccessReplacesBlocksAndCleansStaleCrops() {
        User user = userRepository.save(User.builder()
                .email("ocr-state-" + UUID.randomUUID() + "@example.com")
                .passwordHash("hashed")
                .displayName("OCR State Test")
                .build());
        createdUserIds.add(user.getId());

        Media media = mediaRepository.save(Media.builder()
                .userId(user.getId())
                .sourceType("pdf")
                .fileName("slides.pdf")
                .storedName("slides.pdf")
                .contentType("application/pdf")
                .sizeBytes(1024L)
                .storagePath("users/" + user.getId() + "/unsorted/slides.pdf")
                .url("users/" + user.getId() + "/unsorted/slides.pdf")
                .ocrStatus("pending")
                .build());

        assertThat(ocrStateService.tryMarkProcessing(media.getId())).isTrue();
        assertThat(ocrStateService.tryMarkProcessing(media.getId())).isFalse();

        String oldCrop = "users/" + user.getId() + "/crops/" + media.getId() + "/1_0.png";
        String keptCrop = "users/" + user.getId() + "/crops/" + media.getId() + "/2_0.png";

        IngestionServiceClient.IngestionOutcome firstRun = new IngestionServiceClient.IngestionOutcome(
                "hybrid-yolo-v1",
                45,
                30,
                true,
                "Indexed first 30 pages",
                0.94f,
                "# Page 1",
                List.of(
                        new IngestionServiceClient.IngestionBlockItem(1, 0, "figure", List.of(0.1, 0.1, 0.9, 0.9), "Old diagram", "gemini-vision", 0.9f, oldCrop),
                        new IngestionServiceClient.IngestionBlockItem(2, 0, "figure", List.of(0.1, 0.2, 0.8, 0.7), "Kept diagram", "gemini-vision", 0.95f, keptCrop)
                )
        );

        ocrStateService.persistSuccess(media.getId(), firstRun);

        Media afterFirst = mediaRepository.findById(media.getId()).orElseThrow();
        assertThat(afterFirst.getOcrStatus()).isEqualTo("completed");
        assertThat(afterFirst.getTotalPageCount()).isEqualTo(45);
        assertThat(afterFirst.getProcessedPageCount()).isEqualTo(30);
        assertThat(afterFirst.isTruncated()).isTrue();
        assertThat(afterFirst.getOcrWarning()).isEqualTo("Indexed first 30 pages");

        List<MediaBlock> firstBlocks = mediaBlockRepository.findByMediaIdOrderByPageNumberAscBlockIndexAsc(media.getId());
        assertThat(firstBlocks).hasSize(2);
        assertThat(firstBlocks.get(0).getBboxJson()).containsExactly(0.1, 0.1, 0.9, 0.9);

        // Retry after marking failed: oldCrop removed, keptCrop retained
        ocrStateService.persistFailure(media.getId(), "Temporary failure", "hybrid-yolo-v1");
        assertThat(ocrStateService.tryMarkProcessing(media.getId())).isTrue();

        IngestionServiceClient.IngestionOutcome retryRun = new IngestionServiceClient.IngestionOutcome(
                "hybrid-yolo-v1",
                45,
                45,
                false,
                null,
                0.97f,
                "# Full PDF",
                List.of(
                        new IngestionServiceClient.IngestionBlockItem(2, 0, "figure", List.of(0.1, 0.2, 0.8, 0.7), "Kept diagram", "gemini-vision", 0.97f, keptCrop)
                )
        );

        ocrStateService.persistSuccess(media.getId(), retryRun);

        Media afterRetry = mediaRepository.findById(media.getId()).orElseThrow();
        assertThat(afterRetry.isTruncated()).isFalse();
        assertThat(afterRetry.getProcessedPageCount()).isEqualTo(45);
        assertThat(mediaBlockRepository.findByMediaIdOrderByPageNumberAscBlockIndexAsc(media.getId())).hasSize(1);
        verify(objectStorageService).delete(oldCrop);
        verify(chunkingService, timeout(2_000).times(2)).handleOcrCompleted(any());
    }

    @Test
    void persistSuccessPreservesOcrRetryCountOnVisionFallbackWarningAndResetsWhenClean() {
        User user = userRepository.save(User.builder()
                .email("ocr-warning-retry-" + UUID.randomUUID() + "@example.com")
                .passwordHash("hashed")
                .displayName("OCR Warning Test")
                .build());
        createdUserIds.add(user.getId());

        Media media = mediaRepository.save(Media.builder()
                .userId(user.getId())
                .sourceType("image")
                .fileName("board.jpg")
                .storedName("board.jpg")
                .contentType("image/jpeg")
                .sizeBytes(512L)
                .storagePath("users/" + user.getId() + "/unsorted/board.jpg")
                .url("users/" + user.getId() + "/unsorted/board.jpg")
                .ocrStatus("processing")
                .ocrRetryCount(2)
                .build());

        IngestionServiceClient.IngestionOutcome fallbackOutcome = new IngestionServiceClient.IngestionOutcome(
                "local-ocr",
                1,
                1,
                false,
                "Vision extraction failed; fell back to local OCR",
                0.7f,
                "Fallback text",
                List.of()
        );
        ocrStateService.persistSuccess(media.getId(), fallbackOutcome);

        Media afterFallback = mediaRepository.findById(media.getId()).orElseThrow();
        assertThat(afterFallback.getOcrRetryCount()).isEqualTo(2);
        assertThat(afterFallback.getOcrWarning()).startsWith("Vision extraction failed");

        IngestionServiceClient.IngestionOutcome cleanOutcome = new IngestionServiceClient.IngestionOutcome(
                "gemini-vision",
                1,
                1,
                false,
                null,
                0.98f,
                "Clean vision text",
                List.of()
        );
        ocrStateService.persistSuccess(media.getId(), cleanOutcome);

        Media afterClean = mediaRepository.findById(media.getId()).orElseThrow();
        assertThat(afterClean.getOcrRetryCount()).isZero();
        assertThat(afterClean.getOcrWarning()).isNull();
    }
}
