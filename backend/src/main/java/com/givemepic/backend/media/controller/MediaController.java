package com.givemepic.backend.media.controller;

import com.givemepic.backend.media.dto.MediaBlockResponse;
import com.givemepic.backend.media.dto.MediaResponse;
import com.givemepic.backend.media.dto.UpdateMediaSubjectRequest;
import com.givemepic.backend.media.entity.Media;
import com.givemepic.backend.media.entity.MediaBlock;
import com.givemepic.backend.media.service.MediaService;
import com.givemepic.backend.media.storage.ObjectStorageService;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.InputStreamResource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/media")
@RequiredArgsConstructor
public class MediaController {

    private final MediaService mediaService;
    private final ObjectStorageService objectStorageService;

    @GetMapping
    public ResponseEntity<List<MediaResponse>> list(
            @AuthenticationPrincipal UUID userId,
            @RequestParam(required = false) UUID subjectId,
            @RequestParam(required = false, defaultValue = "false") boolean unassigned) {
        if (unassigned) {
            return ResponseEntity.ok(mediaService.listUnassigned(userId));
        }
        if (subjectId != null) {
            return ResponseEntity.ok(mediaService.listBySubject(userId, subjectId));
        }
        return ResponseEntity.ok(mediaService.list(userId));
    }

    @PostMapping("/upload")
    public ResponseEntity<MediaResponse> upload(
            @AuthenticationPrincipal UUID userId,
            @RequestParam(required = false) UUID subjectId,
            @RequestParam(required = false) String caption,
            @RequestParam(required = false) UUID clientUploadId,
            @RequestParam("file") MultipartFile file) {
        MediaResponse response = mediaService.upload(userId, subjectId, caption, clientUploadId, file);
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    @GetMapping("/presigned-url")
    public ResponseEntity<Map<String, String>> getPresignedUrl(
            @AuthenticationPrincipal UUID userId,
            @RequestParam(required = false) UUID subjectId,
            @RequestParam String fileName,
            @RequestParam(required = false, defaultValue = "application/octet-stream") String contentType,
            @RequestParam(required = false) String sourceType,
            @RequestParam(required = false) Long sizeBytes) {

        if (sizeBytes != null && sizeBytes < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "File size must not be negative");
        }
        long resolvedSizeBytes = sizeBytes != null ? sizeBytes : 0L;
        MediaService.PresignedUploadTarget target = mediaService.preparePresignedUpload(
                userId, subjectId, fileName, contentType, sourceType, resolvedSizeBytes);
        String url = objectStorageService.createPresignedPutUrl(target.objectKey(), target.contentType());

        return ResponseEntity.ok(Map.of(
                "url", url,
                "objectKey", target.objectKey(),
                "contentType", target.contentType()
        ));
    }

    @PostMapping("/confirm-upload")
    public ResponseEntity<MediaResponse> confirmUpload(
            @AuthenticationPrincipal UUID userId,
            @RequestParam(required = false) UUID subjectId,
            @RequestParam(required = false) String caption,
            @RequestParam(required = false) UUID clientUploadId,
            @RequestParam String objectKey,
            @RequestParam String fileName,
            @RequestParam(required = false, defaultValue = "application/octet-stream") String contentType,
            @RequestParam(required = false) String sourceType,
            @RequestParam long sizeBytes) {

        MediaResponse response = mediaService.confirmUpload(
                userId, subjectId, caption, clientUploadId, objectKey, fileName, contentType, sourceType, sizeBytes);
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    @PatchMapping("/{id}/subject")
    public ResponseEntity<MediaResponse> updateSubject(
            @AuthenticationPrincipal UUID userId,
            @PathVariable UUID id,
            @RequestBody UpdateMediaSubjectRequest request) {
        return ResponseEntity.ok(mediaService.updateSubject(userId, id, request != null ? request.subjectId() : null));
    }

    /**
     * Legacy image proxy endpoint kept for backward compatibility.
     */
    @GetMapping("/{id}/image")
    public ResponseEntity<byte[]> image(
            @AuthenticationPrincipal UUID userId,
            @PathVariable UUID id) {
        return mediaService.findByIdForUser(userId, id)
                .map(media -> {
                    byte[] data = objectStorageService.download(media.getStoragePath());
                    String ct = MediaService.resolveSafeContentType(media);
                    return ResponseEntity.ok()
                            .header(HttpHeaders.CACHE_CONTROL, "public, max-age=3600")
                            .header("X-Content-Type-Options", "nosniff")
                            .contentType(MediaType.parseMediaType(ct))
                            .body(data);
                })
                .orElse(ResponseEntity.notFound().build());
    }

    @GetMapping("/{id}/file")
    public ResponseEntity<InputStreamResource> streamFile(
            @AuthenticationPrincipal UUID userId,
            @PathVariable UUID id,
            @RequestParam(required = false, defaultValue = "false") boolean download) {
        Media media = mediaService.getOwnedMedia(userId, id);
        String contentType = MediaService.resolveSafeContentType(media);
        String sourceType = media.getSourceType() != null ? media.getSourceType().toLowerCase() : "image";
        boolean forceAttachment = download || "docx".equals(sourceType) || "pptx".equals(sourceType);

        ContentDisposition disposition = (forceAttachment ? ContentDisposition.attachment() : ContentDisposition.inline())
                .filename(sanitizeFilename(media.getFileName()), StandardCharsets.UTF_8)
                .build();

        ResponseEntity.BodyBuilder builder = ResponseEntity.ok()
                .header("X-Content-Type-Options", "nosniff")
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .contentType(MediaType.parseMediaType(contentType));

        if ("pdf".equals(sourceType) && !forceAttachment) {
            builder.header("Content-Security-Policy", "default-src 'none'; sandbox");
        } else {
            builder.header(HttpHeaders.CACHE_CONTROL, "private, max-age=3600");
        }

        if (media.getSizeBytes() != null && media.getSizeBytes() > 0) {
            builder.contentLength(media.getSizeBytes());
        }

        return builder.body(new InputStreamResource(objectStorageService.openStream(media.getStoragePath())));
    }

    @GetMapping("/{id}/blocks")
    public ResponseEntity<List<MediaBlockResponse>> listBlocks(
            @AuthenticationPrincipal UUID userId,
            @PathVariable UUID id) {
        return ResponseEntity.ok(mediaService.listBlocks(userId, id));
    }

    @GetMapping("/{id}/blocks/{blockId}/crop")
    public ResponseEntity<InputStreamResource> streamCrop(
            @AuthenticationPrincipal UUID userId,
            @PathVariable UUID id,
            @PathVariable UUID blockId) {
        MediaBlock block = mediaService.getOwnedCropBlock(userId, id, blockId);
        return ResponseEntity.ok()
                .header("X-Content-Type-Options", "nosniff")
                .header(HttpHeaders.CACHE_CONTROL, "private, max-age=3600")
                .contentType(MediaType.IMAGE_PNG)
                .body(new InputStreamResource(objectStorageService.openStream(block.getCroppedStoragePath())));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(
            @AuthenticationPrincipal UUID userId,
            @PathVariable UUID id) {
        mediaService.delete(userId, id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/retry")
    public ResponseEntity<Void> retryProcessing(
            @AuthenticationPrincipal UUID userId,
            @PathVariable UUID id) {
        mediaService.retryProcessing(userId, id);
        return ResponseEntity.accepted().build();
    }

    private String sanitizeFilename(String fileName) {
        if (fileName == null || fileName.isBlank()) {
            return "file";
        }
        return fileName.replaceAll("[\\r\\n\"\\\\/]+", "_");
    }
}
