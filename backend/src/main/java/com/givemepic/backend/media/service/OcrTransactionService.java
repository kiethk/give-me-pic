package com.givemepic.backend.media.service;

import com.givemepic.backend.billing.service.QuotaService;
import com.givemepic.backend.media.entity.Media;
import com.givemepic.backend.media.storage.ObjectStorageService;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class OcrTransactionService {

    private static final Logger log = LoggerFactory.getLogger(OcrTransactionService.class);

    static final String EMPTY_OCR_ERROR_MESSAGE =
            "No readable text was detected in this file. Tap Retry or upload a clearer image.";

    private static final java.util.Set<String> FALLBACK_PLACEHOLDERS = java.util.Set.of(
            "[region text unavailable]",
            "[visual diagram — ai description temporarily unavailable]",
            "[visual diagram - ai description temporarily unavailable]"
    );

    static boolean isUsableText(String text) {
        if (text == null) {
            return false;
        }
        String trimmed = text.trim();
        if (trimmed.isEmpty()) {
            return false;
        }
        return !FALLBACK_PLACEHOLDERS.contains(trimmed.toLowerCase(java.util.Locale.ROOT));
    }

    static boolean hasUsableContent(IngestionServiceClient.IngestionOutcome outcome) {
        if (outcome == null) {
            return false;
        }
        List<IngestionServiceClient.IngestionBlockItem> blocks = outcome.blocks();
        if (blocks != null && !blocks.isEmpty()) {
            for (IngestionServiceClient.IngestionBlockItem block : blocks) {
                if (block == null) {
                    continue;
                }
                boolean hasCrop = block.croppedStoragePath() != null && !block.croppedStoragePath().isBlank();
                if (hasCrop || isUsableText(block.contentMarkdown())) {
                    return true;
                }
            }
            return false;
        }
        return isUsableText(outcome.fullMarkdown());
    }

    private final OcrStateService ocrStateService;
    private final IngestionServiceClient ingestionServiceClient;
    private final ObjectStorageService objectStorageService;
    private final OcrEngine ocrEngine;
    private final QuotaService quotaService;

    public void process(UUID mediaId) {
        if (!ocrStateService.tryMarkProcessing(mediaId)) {
            return;
        }

        Media media = ocrStateService.findMedia(mediaId).orElse(null);
        if (media == null) {
            return;
        }

        String engineLabel = ingestionServiceClient.isConfigured() ? "ingestion-service" : ocrEngine.name();

        try {
            IngestionServiceClient.IngestionOutcome outcome;
            if (ingestionServiceClient.isConfigured()) {
                String downloadUrl = objectStorageService.createDownloadUrl(media.getStoragePath());
                int maxPages = quotaService.maxDocumentPagesFor(media.getUserId());
                int maxWords = quotaService.maxDocxWordsFor(media.getUserId());
                outcome = ingestionServiceClient.ingest(media, downloadUrl, maxPages, maxWords);
                validateCropPaths(media, outcome);
            } else {
                String sourceType = media.getSourceType() != null ? media.getSourceType() : "image";
                if (!"image".equalsIgnoreCase(sourceType)) {
                    ocrStateService.persistFailure(mediaId, "Document ingestion service is not configured", "ingestion-service");
                    return;
                }
                byte[] content = objectStorageService.download(media.getStoragePath());
                String rawText = ocrEngine.extractText(content, media.getContentType(), media.getFileName());
                List<IngestionServiceClient.IngestionBlockItem> blocks = (rawText != null && !rawText.isBlank())
                        ? List.of(new IngestionServiceClient.IngestionBlockItem(
                                1,
                                0,
                                "text",
                                List.of(0.0, 0.0, 1.0, 1.0),
                                rawText,
                                ocrEngine.name(),
                                null,
                                null))
                        : List.of();
                outcome = new IngestionServiceClient.IngestionOutcome(
                        ocrEngine.name(),
                        1,
                        1,
                        false,
                        null,
                        null,
                        rawText,
                        blocks
                );
            }

            if (!hasUsableContent(outcome)) {
                String failureReason = (outcome != null && outcome.partialWarning() != null && !outcome.partialWarning().isBlank())
                        ? outcome.partialWarning().trim()
                        : EMPTY_OCR_ERROR_MESSAGE;
                log.warn("OCR extracted no usable text for media {} via {}: {}", mediaId, engineLabel, failureReason);
                ocrStateService.persistFailure(mediaId, failureReason, engineLabel);
                return;
            }

            ocrStateService.persistSuccess(mediaId, outcome);
        } catch (Throwable ex) {
            log.error("Ingestion processing failed for media {}: {}", mediaId, ex.getMessage(), ex);
            ocrStateService.persistFailure(mediaId, sanitizeErrorMessage(ex), engineLabel);
        }
    }

    private void validateCropPaths(Media media, IngestionServiceClient.IngestionOutcome outcome) {
        if (outcome.blocks() == null) {
            return;
        }
        for (IngestionServiceClient.IngestionBlockItem block : outcome.blocks()) {
            String cropPath = block.croppedStoragePath();
            if (cropPath != null && !cropPath.isBlank()
                    && !MediaService.isValidCropPath(media.getUserId(), media.getId(), cropPath)) {
                throw new IllegalStateException("Invalid crop path returned by ingestion service");
            }
        }
    }

    private String sanitizeErrorMessage(Throwable ex) {
        String raw = ex.getMessage();
        if (raw == null || raw.isBlank()) {
            return "Document processing failed";
        }
        if (raw.contains("Document ingestion service is not configured")) {
            return "Document ingestion service is not configured";
        }
        if (raw.contains("Document processing timed out")) {
            return "Document processing timed out";
        }
        if (raw.contains("Invalid crop path")) {
            return "Invalid crop path returned by ingestion service";
        }
        // Strip internal URLs, S3/FS paths, or verbose nested exception details
        String sanitized = raw
                .replaceAll("https?://\\S+", "[redacted]")
                .replaceAll("[\\r\\n]+", " ")
                .trim();
        if (sanitized.length() > 200) {
            sanitized = sanitized.substring(0, 200);
        }
        return sanitized.isBlank() ? "Document processing failed" : sanitized;
    }
}
