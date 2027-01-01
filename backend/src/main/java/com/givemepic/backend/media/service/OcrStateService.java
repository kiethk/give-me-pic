package com.givemepic.backend.media.service;

import com.givemepic.backend.media.entity.Media;
import com.givemepic.backend.media.entity.MediaBlock;
import com.givemepic.backend.media.entity.OcrResult;
import com.givemepic.backend.media.event.OcrCompletedEvent;
import com.givemepic.backend.media.repository.MediaBlockRepository;
import com.givemepic.backend.media.repository.MediaRepository;
import com.givemepic.backend.media.repository.OcrResultRepository;
import com.givemepic.backend.media.storage.ObjectStorageService;
import com.givemepic.backend.subject.service.SubjectSuggestionService;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class OcrStateService {

    private static final Logger log = LoggerFactory.getLogger(OcrStateService.class);
    private static final long RECENT_SUBJECT_WINDOW_SECONDS = 15 * 60L;

    private final MediaRepository mediaRepository;
    private final OcrResultRepository ocrResultRepository;
    private final MediaBlockRepository mediaBlockRepository;
    private final SubjectSuggestionService subjectSuggestionService;
    private final ObjectStorageService objectStorageService;
    private final ApplicationEventPublisher eventPublisher;

    @Transactional(timeout = 15)
    public boolean tryMarkProcessing(UUID mediaId) {
        return mediaRepository.tryMarkProcessing(mediaId) > 0;
    }

    @Transactional(readOnly = true)
    public Optional<Media> findMedia(UUID mediaId) {
        return mediaRepository.findById(mediaId);
    }

    @Transactional(timeout = 15)
    public void persistSuccess(UUID mediaId, IngestionServiceClient.IngestionOutcome outcome) {
        Media media = mediaRepository.findById(mediaId).orElse(null);
        if (media == null) {
            if (outcome != null && outcome.blocks() != null) {
                for (IngestionServiceClient.IngestionBlockItem item : outcome.blocks()) {
                    String cropPath = item != null ? item.croppedStoragePath() : null;
                    if (cropPath != null && !cropPath.isBlank()) {
                        try {
                            objectStorageService.delete(cropPath);
                        } catch (Exception ex) {
                            log.warn("Best-effort orphaned crop deletion failed for {}: {}", cropPath, ex.getMessage());
                        }
                    }
                }
            }
            return;
        }

        List<String> previousCropPaths = mediaBlockRepository.findCroppedPathsByMediaId(mediaId);
        String engineName = outcome.engine() != null && !outcome.engine().isBlank()
                ? outcome.engine()
                : "hybrid-yolo-v1";

        OcrResult result = ocrResultRepository.findByMediaId(mediaId)
                .orElseGet(() -> OcrResult.builder()
                        .mediaId(mediaId)
                        .ocrEngine(engineName)
                        .build());
        result.setOcrEngine(engineName);
        result.setRawText(outcome.fullMarkdown() != null ? outcome.fullMarkdown() : "");
        result.setConfidenceScore(clampConfidence(outcome.averageConfidence()));
        result.setErrorMessage(null);
        result.setProcessedAt(Instant.now());
        OcrResult savedResult = ocrResultRepository.save(result);

        mediaBlockRepository.deleteByMediaId(mediaId);

        List<IngestionServiceClient.IngestionBlockItem> rawBlocks = outcome.blocks() != null ? outcome.blocks() : List.of();
        List<MediaBlock> entities = new ArrayList<>(rawBlocks.size());
        Set<String> retainedCropPaths = new HashSet<>();

        for (IngestionServiceClient.IngestionBlockItem item : rawBlocks) {
            String cropPath = (item.croppedStoragePath() != null && !item.croppedStoragePath().isBlank())
                    ? item.croppedStoragePath()
                    : null;
            if (cropPath != null) {
                retainedCropPaths.add(cropPath);
            }
            entities.add(MediaBlock.builder()
                    .mediaId(mediaId)
                    .ocrResultId(savedResult.getId())
                    .pageNumber(Math.max(1, item.pageNumber()))
                    .blockIndex(Math.max(0, item.blockIndex()))
                    .blockType(normalizeBlockType(item.blockType()))
                    .bboxJson(normalizeBbox(item.bbox()))
                    .croppedStoragePath(cropPath)
                    .contentMarkdown(item.contentMarkdown() != null ? item.contentMarkdown() : "")
                    .ocrEngine(item.ocrEngine() != null && !item.ocrEngine().isBlank() ? item.ocrEngine() : engineName)
                    .confidenceScore(clampConfidence(item.confidence()))
                    .build());
        }

        if (!entities.isEmpty()) {
            mediaBlockRepository.saveAll(entities);
        }

        int totalPages = Math.max(1, outcome.totalPageCount());
        int processedPages = Math.min(totalPages, Math.max(0, outcome.processedPageCount()));
        media.setTotalPageCount(totalPages);
        media.setProcessedPageCount(processedPages);
        media.setTruncated(outcome.truncated());
        String warning = sanitizeOptionalWarning(outcome.partialWarning());
        media.setOcrWarning(warning);
        media.setOcrStatus("completed");
        media.setOcrError(null);
        if (warning == null || !warning.startsWith("Vision extraction failed")) {
            media.setOcrRetryCount(0);
        }
        media.setEmbeddingRetryCount(0);

        boolean hasChunkableText = entities.isEmpty()
                ? !result.getRawText().isBlank()
                : entities.stream().anyMatch(block -> block.getContentMarkdown() != null && !block.getContentMarkdown().isBlank());
        if (!hasChunkableText) {
            media.setEmbeddingStatus("completed");
            media.setEmbeddingError(null);
        }

        classifySubjectIfPending(media, result.getRawText());
        mediaRepository.save(media);

        List<String> orphanedCropPaths = previousCropPaths.stream()
                .filter(path -> !retainedCropPaths.contains(path))
                .toList();
        if (!orphanedCropPaths.isEmpty()) {
            runAfterCommit(() -> {
                for (String stalePath : orphanedCropPaths) {
                    try {
                        objectStorageService.delete(stalePath);
                    } catch (Exception ex) {
                        log.warn("Best-effort stale crop deletion failed for {}: {}", stalePath, ex.getMessage());
                    }
                }
            });
        }

        eventPublisher.publishEvent(new OcrCompletedEvent(mediaId, savedResult.getId()));
    }

    @Transactional(timeout = 15)
    public void persistFailure(UUID mediaId, String sanitizedError, String engineName) {
        Media media = mediaRepository.findById(mediaId).orElse(null);
        if (media == null) {
            return;
        }

        media.setOcrStatus("failed");
        media.setOcrError(sanitizedError);
        if (media.getSubjectId() == null && "pending".equals(media.getClassificationStatus())) {
            media.setClassificationStatus("unassigned");
        }

        String resolvedEngine = (engineName != null && !engineName.isBlank()) ? engineName : "ingestion-service";
        OcrResult result = ocrResultRepository.findByMediaId(mediaId)
                .orElseGet(() -> OcrResult.builder()
                        .mediaId(mediaId)
                        .ocrEngine(resolvedEngine)
                        .build());
        result.setErrorMessage(sanitizedError);
        result.setProcessedAt(Instant.now());
        ocrResultRepository.save(result);

        mediaRepository.save(media);
    }

    private void classifySubjectIfPending(Media media, String rawText) {
        if (media.getSubjectId() != null || !"pending".equals(media.getClassificationStatus())) {
            return;
        }

        try {
            UUID recentSubjectId = mediaRepository
                    .findFirstByUserIdAndSubjectIdIsNotNullAndCreatedAtAfterOrderByCreatedAtDesc(
                            media.getUserId(),
                            Instant.now().minusSeconds(RECENT_SUBJECT_WINDOW_SECONDS))
                    .map(Media::getSubjectId)
                    .orElse(null);

            Optional<UUID> resolvedSubjectId = subjectSuggestionService.classifyAndResolveSubjectFromOcrText(
                    media.getUserId(), rawText, recentSubjectId);

            if (resolvedSubjectId.isPresent()) {
                media.setSubjectId(resolvedSubjectId.get());
                media.setClassificationStatus("completed");
            } else {
                media.setClassificationStatus("unassigned");
            }
        } catch (Exception ex) {
            log.warn("Auto-classification failed for media {}, marking unassigned: {}", media.getId(), ex.getMessage());
            media.setClassificationStatus("unassigned");
        }
    }

    private void runAfterCommit(Runnable task) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    task.run();
                }
            });
        } else {
            task.run();
        }
    }

    private String normalizeBlockType(String blockType) {
        if (blockType == null) {
            return "text";
        }
        return switch (blockType.trim().toLowerCase()) {
            case "title", "text", "table", "equation", "figure", "caption" -> blockType.trim().toLowerCase();
            default -> "text";
        };
    }

    private List<Double> normalizeBbox(List<Double> bbox) {
        if (bbox == null || bbox.size() != 4) {
            return null;
        }
        for (Double val : bbox) {
            if (val == null || val.isNaN() || val.isInfinite()) {
                return null;
            }
        }
        return bbox;
    }

    private Float clampConfidence(Float confidence) {
        if (confidence == null || confidence.isNaN() || confidence.isInfinite()) {
            return null;
        }
        return Math.max(0.0f, Math.min(1.0f, confidence));
    }

    private String sanitizeOptionalWarning(String warning) {
        if (warning == null || warning.isBlank()) {
            return null;
        }
        String cleaned = warning.replaceAll("https?://\\S+", "[redacted-url]").trim();
        return cleaned.length() > 500 ? cleaned.substring(0, 500) : cleaned;
    }
}
