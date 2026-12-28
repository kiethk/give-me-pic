package com.givemepic.backend.media.service;

import com.givemepic.backend.billing.service.QuotaService;
import com.givemepic.backend.media.entity.Media;
import com.givemepic.backend.media.storage.ObjectStorageService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class OcrProcessingServiceTests {

    @Mock
    private OcrStateService ocrStateService;

    @Mock
    private IngestionServiceClient ingestionServiceClient;

    @Mock
    private ObjectStorageService objectStorageService;

    @Mock
    private OcrEngine ocrEngine;

    @Mock
    private QuotaService quotaService;

    @InjectMocks
    private OcrTransactionService ocrTransactionService;

    @Test
    void tryMarkProcessingAtomicCasPreventsDuplicateConcurrentRuns() {
        UUID mediaId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Media media = media(mediaId, userId, "pdf");

        when(ocrStateService.tryMarkProcessing(mediaId)).thenReturn(true, false);
        when(ocrStateService.findMedia(mediaId)).thenReturn(Optional.of(media));
        when(ingestionServiceClient.isConfigured()).thenReturn(true);
        when(objectStorageService.createDownloadUrl(media.getStoragePath())).thenReturn("https://s3.example/doc.pdf");
        when(quotaService.maxDocumentPagesFor(userId)).thenReturn(30);
        when(quotaService.maxDocxWordsFor(userId)).thenReturn(15_000);
        when(ingestionServiceClient.ingest(eq(media), eq("https://s3.example/doc.pdf"), eq(30), eq(15_000)))
                .thenReturn(new IngestionServiceClient.IngestionOutcome(
                        "hybrid-yolo-v1", 2, 2, false, null, 0.96f, "# Notes", List.of()));

        ocrTransactionService.process(mediaId);
        ocrTransactionService.process(mediaId);

        verify(ingestionServiceClient, times(1)).ingest(any(), any(), eq(30), eq(15_000));
        verify(ocrStateService, times(1)).persistSuccess(eq(mediaId), any());
    }

    @Test
    void rejectsTamperedCropPathFromPythonService() {
        UUID mediaId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        UUID otherUserId = UUID.randomUUID();
        Media media = media(mediaId, userId, "pdf");

        when(ocrStateService.tryMarkProcessing(mediaId)).thenReturn(true);
        when(ocrStateService.findMedia(mediaId)).thenReturn(Optional.of(media));
        when(ingestionServiceClient.isConfigured()).thenReturn(true);
        when(objectStorageService.createDownloadUrl(media.getStoragePath())).thenReturn("https://s3.example/doc.pdf");
        when(quotaService.maxDocumentPagesFor(userId)).thenReturn(30);
        when(quotaService.maxDocxWordsFor(userId)).thenReturn(15_000);

        IngestionServiceClient.IngestionBlockItem tamperedBlock = new IngestionServiceClient.IngestionBlockItem(
                1,
                0,
                "figure",
                List.of(0.1, 0.2, 0.8, 0.9),
                "### Diagram",
                "gemini-vision",
                0.95f,
                "users/" + otherUserId + "/crops/" + mediaId + "/1_0.png"
        );
        when(ingestionServiceClient.ingest(any(), any(), eq(30), eq(15_000)))
                .thenReturn(new IngestionServiceClient.IngestionOutcome(
                        "hybrid-yolo-v1", 1, 1, false, null, 0.95f, "### Diagram", List.of(tamperedBlock)));

        ocrTransactionService.process(mediaId);

        verify(ocrStateService, never()).persistSuccess(any(), any());
        verify(ocrStateService).persistFailure(eq(mediaId), eq("Invalid crop path returned by ingestion service"), eq("ingestion-service"));
    }

    @Test
    void fallsBackToGeminiVisionWhenIngestionUrlIsBlank() {
        UUID imageMediaId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Media imageMedia = media(imageMediaId, userId, "image");

        when(ocrStateService.tryMarkProcessing(imageMediaId)).thenReturn(true);
        when(ocrStateService.findMedia(imageMediaId)).thenReturn(Optional.of(imageMedia));
        when(ingestionServiceClient.isConfigured()).thenReturn(false);
        when(objectStorageService.download(imageMedia.getStoragePath())).thenReturn(new byte[]{1, 2});
        when(ocrEngine.extractText(any(), eq("image/jpeg"), eq("notes.jpg"))).thenReturn("Newton's laws");
        when(ocrEngine.name()).thenReturn("gemini-vision");

        ocrTransactionService.process(imageMediaId);

        ArgumentCaptor<IngestionServiceClient.IngestionOutcome> outcomeCaptor =
                ArgumentCaptor.forClass(IngestionServiceClient.IngestionOutcome.class);
        verify(ocrStateService).persistSuccess(eq(imageMediaId), outcomeCaptor.capture());
        IngestionServiceClient.IngestionOutcome captured = outcomeCaptor.getValue();
        assertEquals("gemini-vision", captured.engine());
        assertEquals("Newton's laws", captured.fullMarkdown());
        assertEquals(1, captured.blocks().size());
        assertEquals(List.of(0.0, 0.0, 1.0, 1.0), captured.blocks().get(0).bbox());

        UUID pdfMediaId = UUID.randomUUID();
        Media pdfMedia = media(pdfMediaId, userId, "pdf");
        when(ocrStateService.tryMarkProcessing(pdfMediaId)).thenReturn(true);
        when(ocrStateService.findMedia(pdfMediaId)).thenReturn(Optional.of(pdfMedia));

        ocrTransactionService.process(pdfMediaId);

        verify(ocrStateService).persistFailure(
                eq(pdfMediaId),
                eq("Document ingestion service is not configured"),
                eq("ingestion-service")
        );
        verifyNoInteractions(quotaService);
    }

    @Test
    void processStoresSanitizedFailureWhenStorageFails() {
        UUID mediaId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Media imageMedia = media(mediaId, userId, "image");

        when(ocrStateService.tryMarkProcessing(mediaId)).thenReturn(true);
        when(ocrStateService.findMedia(mediaId)).thenReturn(Optional.of(imageMedia));
        when(ingestionServiceClient.isConfigured()).thenReturn(false);
        when(ocrEngine.name()).thenReturn("gemini-vision");
        when(objectStorageService.download(imageMedia.getStoragePath()))
                .thenThrow(new IllegalStateException("Storage unreachable at https://internal-minio:9000/bucket"));

        ocrTransactionService.process(mediaId);

        ArgumentCaptor<String> errorCaptor = ArgumentCaptor.forClass(String.class);
        verify(ocrStateService).persistFailure(eq(mediaId), errorCaptor.capture(), eq("gemini-vision"));
        assertFalse(errorCaptor.getValue().contains("https://internal-minio:9000"));
        assertTrue(errorCaptor.getValue().contains("[redacted]"));
    }

    @Test
    void marksFailedWhenLocalOcrReturnsBlankText() {
        UUID mediaId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Media imageMedia = media(mediaId, userId, "image");

        when(ocrStateService.tryMarkProcessing(mediaId)).thenReturn(true);
        when(ocrStateService.findMedia(mediaId)).thenReturn(Optional.of(imageMedia));
        when(ingestionServiceClient.isConfigured()).thenReturn(false);
        when(objectStorageService.download(imageMedia.getStoragePath())).thenReturn(new byte[]{1, 2});
        when(ocrEngine.extractText(any(), eq("image/jpeg"), eq("notes.jpg"))).thenReturn("   ");
        when(ocrEngine.name()).thenReturn("gemini-vision");

        ocrTransactionService.process(mediaId);

        verify(ocrStateService, never()).persistSuccess(any(), any());
        verify(ocrStateService).persistFailure(
                eq(mediaId),
                eq(OcrTransactionService.EMPTY_OCR_ERROR_MESSAGE),
                eq("gemini-vision")
        );
    }

    @Test
    void marksFailedWhenIngestionReturnsOnlyFallbackPlaceholdersAndNoCrops() {
        UUID mediaId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Media imageMedia = media(mediaId, userId, "image");

        when(ocrStateService.tryMarkProcessing(mediaId)).thenReturn(true);
        when(ocrStateService.findMedia(mediaId)).thenReturn(Optional.of(imageMedia));
        when(ingestionServiceClient.isConfigured()).thenReturn(true);
        when(objectStorageService.createDownloadUrl(imageMedia.getStoragePath())).thenReturn("https://s3.example/slide.jpg");
        when(quotaService.maxDocumentPagesFor(userId)).thenReturn(30);
        when(quotaService.maxDocxWordsFor(userId)).thenReturn(15_000);

        IngestionServiceClient.IngestionBlockItem placeholderBlock = new IngestionServiceClient.IngestionBlockItem(
                1, 0, "text", List.of(0.0, 0.0, 1.0, 1.0),
                "[Region text unavailable]", "fallback", null, null
        );
        when(ingestionServiceClient.ingest(any(), any(), eq(30), eq(15_000)))
                .thenReturn(new IngestionServiceClient.IngestionOutcome(
                        "hybrid-yolo-v1", 1, 1, false, null, null,
                        "[Region text unavailable]", List.of(placeholderBlock)));

        ocrTransactionService.process(mediaId);

        verify(ocrStateService, never()).persistSuccess(any(), any());
        verify(ocrStateService).persistFailure(
                eq(mediaId),
                eq(OcrTransactionService.EMPTY_OCR_ERROR_MESSAGE),
                eq("ingestion-service")
        );
    }

    @Test
    void marksFailedWhenBlocksAreEmptyTextEvenIfFullMarkdownIsNonBlank() {
        UUID mediaId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Media pdfMedia = media(mediaId, userId, "pdf");

        when(ocrStateService.tryMarkProcessing(mediaId)).thenReturn(true);
        when(ocrStateService.findMedia(mediaId)).thenReturn(Optional.of(pdfMedia));
        when(ingestionServiceClient.isConfigured()).thenReturn(true);
        when(objectStorageService.createDownloadUrl(pdfMedia.getStoragePath())).thenReturn("https://s3.example/doc.pdf");
        when(quotaService.maxDocumentPagesFor(userId)).thenReturn(30);
        when(quotaService.maxDocxWordsFor(userId)).thenReturn(15_000);

        IngestionServiceClient.IngestionBlockItem emptyBlock = new IngestionServiceClient.IngestionBlockItem(
                1, 0, "text", List.of(0.0, 0.0, 1.0, 1.0), "   ", "fallback", null, null
        );
        when(ingestionServiceClient.ingest(any(), any(), eq(30), eq(15_000)))
                .thenReturn(new IngestionServiceClient.IngestionOutcome(
                        "hybrid-yolo-v1", 1, 1, false, null, null,
                        "stale markdown", List.of(emptyBlock)));

        ocrTransactionService.process(mediaId);

        verify(ocrStateService, never()).persistSuccess(any(), any());
        verify(ocrStateService).persistFailure(
                eq(mediaId),
                eq(OcrTransactionService.EMPTY_OCR_ERROR_MESSAGE),
                eq("ingestion-service")
        );
    }

    @Test
    void allowsFigureCropOnlyBlockWithValidCropPath() {
        UUID mediaId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Media pdfMedia = media(mediaId, userId, "pdf");

        when(ocrStateService.tryMarkProcessing(mediaId)).thenReturn(true);
        when(ocrStateService.findMedia(mediaId)).thenReturn(Optional.of(pdfMedia));
        when(ingestionServiceClient.isConfigured()).thenReturn(true);
        when(objectStorageService.createDownloadUrl(pdfMedia.getStoragePath())).thenReturn("https://s3.example/doc.pdf");
        when(quotaService.maxDocumentPagesFor(userId)).thenReturn(30);
        when(quotaService.maxDocxWordsFor(userId)).thenReturn(15_000);

        String validCropPath = "users/" + userId + "/crops/" + mediaId + "/1_0.png";
        IngestionServiceClient.IngestionBlockItem figureBlock = new IngestionServiceClient.IngestionBlockItem(
                1, 0, "figure", List.of(0.1, 0.2, 0.8, 0.9),
                "", "crop-only", null, validCropPath
        );
        when(ingestionServiceClient.ingest(any(), any(), eq(30), eq(15_000)))
                .thenReturn(new IngestionServiceClient.IngestionOutcome(
                        "hybrid-yolo-v1", 1, 1, false, null, null,
                        "", List.of(figureBlock)));

        ocrTransactionService.process(mediaId);

        verify(ocrStateService, never()).persistFailure(any(), any(), any());
        verify(ocrStateService).persistSuccess(eq(mediaId), any());
    }

    @Test
    void preservesPartialWarningWhenEmptyOutcomeWasCausedByVisionFailure() {
        UUID mediaId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Media imageMedia = media(mediaId, userId, "image");

        when(ocrStateService.tryMarkProcessing(mediaId)).thenReturn(true);
        when(ocrStateService.findMedia(mediaId)).thenReturn(Optional.of(imageMedia));
        when(ingestionServiceClient.isConfigured()).thenReturn(true);
        when(objectStorageService.createDownloadUrl(imageMedia.getStoragePath())).thenReturn("https://s3.example/slide.jpg");
        when(quotaService.maxDocumentPagesFor(userId)).thenReturn(30);
        when(quotaService.maxDocxWordsFor(userId)).thenReturn(15_000);

        when(ingestionServiceClient.ingest(any(), any(), eq(30), eq(15_000)))
                .thenReturn(new IngestionServiceClient.IngestionOutcome(
                        "hybrid-yolo-v1", 1, 1, false,
                        "Vision extraction failed; fell back to local OCR", null,
                        "", List.of()));

        ocrTransactionService.process(mediaId);

        verify(ocrStateService, never()).persistSuccess(any(), any());
        verify(ocrStateService).persistFailure(
                eq(mediaId),
                eq("Vision extraction failed; fell back to local OCR"),
                eq("ingestion-service")
        );
    }

    private Media media(UUID mediaId, UUID userId, String sourceType) {
        String fileName = "image".equals(sourceType) ? "notes.jpg" : "slides.pdf";
        String contentType = "image".equals(sourceType) ? "image/jpeg" : "application/pdf";
        return Media.builder()
                .id(mediaId)
                .userId(userId)
                .subjectId(UUID.randomUUID())
                .sourceType(sourceType)
                .fileName(fileName)
                .storedName("object." + sourceType)
                .contentType(contentType)
                .sizeBytes(200L)
                .storagePath("users/" + userId + "/subject/" + fileName)
                .url("object")
                .build();
    }
}
