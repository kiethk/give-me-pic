package com.givemepic.backend.media.service;

import com.givemepic.backend.billing.service.QuotaService;
import com.givemepic.backend.common.exception.QuotaExceededException;
import com.givemepic.backend.media.dto.MediaBlockResponse;
import com.givemepic.backend.media.dto.MediaResponse;
import com.givemepic.backend.media.entity.Media;
import com.givemepic.backend.media.entity.MediaBlock;
import com.givemepic.backend.media.event.EmbeddingRetryRequestedEvent;
import com.givemepic.backend.media.event.MediaUploadedEvent;
import com.givemepic.backend.media.repository.MediaBlockRepository;
import com.givemepic.backend.media.repository.MediaRepository;
import com.givemepic.backend.media.storage.ObjectStorageService;
import com.givemepic.backend.subject.entity.Subject;
import com.givemepic.backend.subject.repository.SubjectRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.net.URLConnection;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

@Service
@Slf4j
@RequiredArgsConstructor
public class MediaService {

    public static final String MIME_PDF = "application/pdf";
    public static final String MIME_DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    public static final String MIME_PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

    private static final Set<String> ALLOWED_IMAGE_MIME_TYPES = Set.of(
            "image/jpeg",
            "image/png",
            "image/webp",
            "image/heic",
            "image/heif"
    );

    private static final Set<String> DOCUMENT_SOURCE_TYPES = Set.of("pdf", "docx", "pptx");

    private final MediaRepository mediaRepository;
    private final MediaBlockRepository mediaBlockRepository;
    private final SubjectRepository subjectRepository;
    private final ObjectStorageService objectStorageService;
    private final ApplicationEventPublisher eventPublisher;
    private final QuotaService quotaService;

    @Value("${app.media.max-file-size-bytes:20971520}")
    private long maxFileSizeBytes;

    @Value("${app.media.max-document-size-bytes:26214400}")
    private long maxDocumentSizeBytes;

    public record PresignedUploadTarget(String objectKey, String contentType, String sourceType) {}

    /** Returns the backend proxy URL for an image. Accessible from any LAN client via port 8080. */
    private String imageProxyUrl(UUID mediaId) {
        return "/api/media/" + mediaId + "/image";
    }

    @Transactional(readOnly = true)
    public List<MediaResponse> list(UUID userId) {
        return mediaRepository.findByUserIdOrderByCreatedAtDesc(userId)
                .stream()
                .map(media -> MediaResponse.from(media, imageProxyUrl(media.getId())))
                .toList();
    }

    @Transactional(readOnly = true)
    public Optional<Media> findByIdForUser(UUID userId, UUID mediaId) {
        return mediaRepository.findById(mediaId)
                .filter(m -> m.getUserId().equals(userId));
    }

    @Transactional(readOnly = true)
    public Media getOwnedMedia(UUID userId, UUID mediaId) {
        Media media = mediaRepository.findById(mediaId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "File not found"));
        if (!media.getUserId().equals(userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You do not have permission to access this file");
        }
        return media;
    }

    @Transactional(readOnly = true)
    public List<MediaBlockResponse> listBlocks(UUID userId, UUID mediaId) {
        getOwnedMedia(userId, mediaId);
        return mediaBlockRepository.findByMediaIdOrderByPageNumberAscBlockIndexAsc(mediaId)
                .stream()
                .map(MediaBlockResponse::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public MediaBlock getOwnedCropBlock(UUID userId, UUID mediaId, UUID blockId) {
        getOwnedMedia(userId, mediaId);
        MediaBlock block = mediaBlockRepository.findByIdAndMediaId(blockId, mediaId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Block not found"));
        String cropPath = block.getCroppedStoragePath();
        if (cropPath == null || !isValidCropPath(userId, mediaId, cropPath)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Cropped image not found");
        }
        return block;
    }

    public static boolean isValidCropPath(UUID userId, UUID mediaId, String cropPath) {
        if (userId == null || mediaId == null || cropPath == null) {
            return false;
        }
        Pattern pattern = Pattern.compile("^users/" + Pattern.quote(userId.toString())
                + "/crops/" + Pattern.quote(mediaId.toString()) + "/\\d+_\\d+\\.png$");
        return pattern.matcher(cropPath).matches();
    }

    public static String resolveSafeContentType(Media media) {
        String sourceType = media.getSourceType() != null ? media.getSourceType().toLowerCase(Locale.ROOT) : "image";
        return switch (sourceType) {
            case "pdf" -> MIME_PDF;
            case "docx" -> MIME_DOCX;
            case "pptx" -> MIME_PPTX;
            default -> {
                String storedCt = media.getContentType();
                if (storedCt != null && ALLOWED_IMAGE_MIME_TYPES.contains(storedCt.toLowerCase(Locale.ROOT))) {
                    yield storedCt.toLowerCase(Locale.ROOT);
                }
                yield "application/octet-stream";
            }
        };
    }

    @Transactional(readOnly = true)
    public List<MediaResponse> listBySubject(UUID userId, UUID subjectId) {
        validateSubjectOwnership(userId, subjectId);
        return mediaRepository.findByUserIdAndSubjectIdOrderByCreatedAtDesc(userId, subjectId)
                .stream()
                .map(media -> MediaResponse.from(media, imageProxyUrl(media.getId())))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<MediaResponse> listUnassigned(UUID userId) {
        return mediaRepository.findByUserIdAndSubjectIdIsNullOrderByCreatedAtDesc(userId)
                .stream()
                .map(media -> MediaResponse.from(media, imageProxyUrl(media.getId())))
                .toList();
    }

    @Transactional
    public MediaResponse upload(UUID userId, UUID subjectId, String caption, UUID clientUploadId, MultipartFile file) {
        if (clientUploadId != null) {
            Optional<Media> existing = mediaRepository.findByUserIdAndClientUploadId(userId, clientUploadId);
            if (existing.isPresent()) {
                return MediaResponse.from(existing.get(), imageProxyUrl(existing.get().getId()));
            }
        }

        if (subjectId != null) {
            validateSubjectOwnership(userId, subjectId);
        }
        if (file == null || file.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "File must not be empty");
        }
        String originalName = Objects.requireNonNullElse(file.getOriginalFilename(), "upload");
        String resolvedContentType = resolveImageContentType(file.getContentType(), originalName);
        if (resolvedContentType == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Only image files are supported");
        }
        if (file.getSize() > maxFileSizeBytes) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Image exceeds maximum allowed size");
        }
        String objectKey = buildObjectKey(userId, subjectId, originalName);
        String storedName = objectKey.substring(objectKey.lastIndexOf('/') + 1);
        quotaService.consumeUploadQuota(userId, file.getSize());
        try {
            objectStorageService.store(objectKey, file);
            Media media = Media.builder()
                    .userId(userId)
                    .subjectId(subjectId)
                    .classificationStatus(subjectId != null ? "manual" : "pending")
                    .sourceType("image")
                    .totalPageCount(1)
                    .processedPageCount(1)
                    .truncated(false)
                    .fileName(originalName)
                    .storedName(storedName)
                    .contentType(resolvedContentType)
                    .sizeBytes(file.getSize())
                    .caption(caption)
                    .storagePath(objectKey)
                    .url(objectKey)
                    .clientUploadId(clientUploadId)
                    .build();
            Media savedMedia = mediaRepository.save(media);
            eventPublisher.publishEvent(new MediaUploadedEvent(savedMedia.getId()));
            return MediaResponse.from(savedMedia, imageProxyUrl(savedMedia.getId()));
        } catch (DataIntegrityViolationException ex) {
            if (clientUploadId != null) {
                Optional<Media> existing = mediaRepository.findByUserIdAndClientUploadId(userId, clientUploadId);
                if (existing.isPresent()) {
                    return MediaResponse.from(existing.get(), imageProxyUrl(existing.get().getId()));
                }
            }
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Client upload ID conflict", ex);
        } catch (RuntimeException ex) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to save file to storage", ex);
        }
    }

    public String generateObjectKey(UUID userId, UUID subjectId, String originalName) {
        return generateObjectKey(userId, subjectId, originalName, 0L);
    }

    public String generateObjectKey(UUID userId, UUID subjectId, String originalName, long sizeBytes) {
        return preparePresignedUpload(userId, subjectId, originalName, null, null, sizeBytes).objectKey();
    }

    @Transactional
    public PresignedUploadTarget preparePresignedUpload(
            UUID userId,
            UUID subjectId,
            String fileName,
            String contentType,
            String sourceType,
            long sizeBytes) {
        if (subjectId != null) {
            validateSubjectOwnership(userId, subjectId);
        }
        if (sizeBytes < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "File size must not be negative");
        }

        ResolvedType resolved = resolveType(sourceType, contentType, fileName);
        long maxAllowed = isDocumentType(resolved.sourceType()) ? maxDocumentSizeBytes : maxFileSizeBytes;
        if (sizeBytes > maxAllowed) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "File exceeds maximum allowed size");
        }

        if (isDocumentType(resolved.sourceType())) {
            quotaService.checkDocumentQuota(userId, sizeBytes);
        } else {
            quotaService.assertUploadAllowed(userId, sizeBytes);
        }

        String objectKey = buildObjectKey(userId, subjectId, fileName);
        return new PresignedUploadTarget(objectKey, resolved.contentType(), resolved.sourceType());
    }

    private String buildObjectKey(UUID userId, UUID subjectId, String originalName) {
        String sanitized = Objects.requireNonNullElse(originalName, "upload")
                .replace("\\", "/")
                .replace("..", "");
        String baseName = sanitized.substring(sanitized.lastIndexOf('/') + 1);
        if (baseName.isBlank()) {
            baseName = "upload";
        }
        String storedName = UUID.randomUUID() + "_" + baseName;
        String folder = subjectId != null ? subjectId.toString() : "unsorted";
        return "users/" + userId + "/" + folder + "/" + storedName;
    }

    @Transactional
    public MediaResponse confirmUpload(
            UUID userId,
            UUID subjectId,
            String caption,
            UUID clientUploadId,
            String objectKey,
            String fileName,
            String contentType,
            long sizeBytes) {
        return confirmUpload(userId, subjectId, caption, clientUploadId, objectKey, fileName, contentType, null, sizeBytes);
    }

    @Transactional
    public MediaResponse confirmUpload(
            UUID userId,
            UUID subjectId,
            String caption,
            UUID clientUploadId,
            String objectKey,
            String fileName,
            String contentType,
            String sourceType,
            long sizeBytes) {
        if (clientUploadId != null) {
            Optional<Media> existing = mediaRepository.findByUserIdAndClientUploadId(userId, clientUploadId);
            if (existing.isPresent()) {
                return MediaResponse.from(existing.get(), imageProxyUrl(existing.get().getId()));
            }
        }

        validateObjectKeyOwnership(userId, objectKey);

        if (subjectId != null) {
            validateSubjectOwnership(userId, subjectId);
        }
        if (sizeBytes < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "File size must not be negative");
        }

        ResolvedType resolved;
        try {
            resolved = resolveType(sourceType, contentType, fileName);
        } catch (ResponseStatusException ex) {
            safeDeleteS3Object(objectKey);
            throw ex;
        }

        long maxAllowed = isDocumentType(resolved.sourceType()) ? maxDocumentSizeBytes : maxFileSizeBytes;
        if (sizeBytes > maxAllowed) {
            safeDeleteS3Object(objectKey);
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "File exceeds maximum allowed size");
        }

        long actualSize;
        try {
            actualSize = objectStorageService.getObjectSize(objectKey);
        } catch (RuntimeException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Uploaded object not found in storage");
        }
        if (actualSize <= 0 || actualSize > maxAllowed) {
            safeDeleteS3Object(objectKey);
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Uploaded file size is invalid or exceeds limit");
        }

        byte[] headerBytes;
        try {
            headerBytes = objectStorageService.downloadRange(objectKey, 0L, 15L);
        } catch (RuntimeException ex) {
            safeDeleteS3Object(objectKey);
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unable to verify uploaded file content");
        }

        if (!matchesMagicBytes(resolved.sourceType(), headerBytes)) {
            safeDeleteS3Object(objectKey);
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Uploaded file content does not match declared file type");
        }

        try {
            if (isDocumentType(resolved.sourceType())) {
                quotaService.consumeDocumentQuota(userId, actualSize);
            } else {
                quotaService.consumeUploadQuota(userId, actualSize);
            }
        } catch (QuotaExceededException ex) {
            safeDeleteS3Object(objectKey);
            throw ex;
        }

        try {
            Media media = Media.builder()
                    .userId(userId)
                    .subjectId(subjectId)
                    .classificationStatus(subjectId != null ? "manual" : "pending")
                    .sourceType(resolved.sourceType())
                    .totalPageCount(1)
                    .processedPageCount(1)
                    .truncated(false)
                    .fileName(fileName)
                    .storedName(objectKey.substring(objectKey.lastIndexOf('/') + 1))
                    .contentType(resolved.contentType())
                    .sizeBytes(actualSize)
                    .caption(caption)
                    .storagePath(objectKey)
                    .url(objectKey)
                    .clientUploadId(clientUploadId)
                    .build();
            Media savedMedia = mediaRepository.save(media);
            eventPublisher.publishEvent(new MediaUploadedEvent(savedMedia.getId()));
            return MediaResponse.from(savedMedia, imageProxyUrl(savedMedia.getId()));
        } catch (DataIntegrityViolationException ex) {
            if (clientUploadId != null) {
                Optional<Media> existing = mediaRepository.findByUserIdAndClientUploadId(userId, clientUploadId);
                if (existing.isPresent()) {
                    return MediaResponse.from(existing.get(), imageProxyUrl(existing.get().getId()));
                }
            }
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Client upload ID conflict", ex);
        } catch (RuntimeException ex) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to save file to storage", ex);
        }
    }

    @Transactional
    public void delete(UUID userId, UUID mediaId) {
        Media media = getOwnedMedia(userId, mediaId);

        objectStorageService.delete(media.getStoragePath());
        mediaRepository.delete(media);
        quotaService.releaseStorage(userId, media.getSizeBytes());

        String cropPrefix = "users/" + userId + "/crops/" + mediaId + "/";
        runAfterCommit(() -> {
            try {
                objectStorageService.deleteByPrefix(cropPrefix);
            } catch (Exception ex) {
                log.warn("Best-effort S3 crop cleanup failed for prefix {}: {}", cropPrefix, ex.getMessage());
            }
        });
    }

    @Transactional
    public MediaResponse updateSubject(UUID userId, UUID mediaId, UUID subjectId) {
        Media media = mediaRepository.findById(mediaId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "File not found"));
        if (!media.getUserId().equals(userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You do not have permission to update this file");
        }

        if (subjectId != null) {
            validateSubjectOwnership(userId, subjectId);
            media.setSubjectId(subjectId);
            media.setClassificationStatus("manual");
        } else {
            media.setSubjectId(null);
            media.setClassificationStatus("unassigned");
        }

        Media saved = mediaRepository.save(media);
        return MediaResponse.from(saved, imageProxyUrl(saved.getId()));
    }

    @Transactional
    public void retryProcessing(UUID userId, UUID mediaId) {
        Media media = mediaRepository.findById(mediaId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "File not found"));
        if (!media.getUserId().equals(userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You do not have permission to process this file");
        }

        boolean hasOcrError = "failed".equals(media.getOcrStatus())
                || (media.getOcrWarning() != null && !media.getOcrWarning().isBlank());
        boolean hasEmbeddingError = "failed".equals(media.getEmbeddingStatus());

        if (!hasOcrError && !hasEmbeddingError) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "This file does not have a processing error to retry");
        }

        if (hasOcrError) {
            media.setOcrStatus("pending");
            media.setOcrError(null);
            media.setOcrWarning(null);
            media.setOcrRetryCount(0);
            media.setEmbeddingStatus("pending");
            media.setEmbeddingError(null);
            media.setEmbeddingRetryCount(0);
            if (media.getSubjectId() == null) {
                media.setClassificationStatus("pending");
            }
            mediaRepository.save(media);
            eventPublisher.publishEvent(new MediaUploadedEvent(media.getId()));
        } else {
            media.setEmbeddingStatus("pending");
            media.setEmbeddingError(null);
            media.setEmbeddingRetryCount(0);
            mediaRepository.save(media);
            eventPublisher.publishEvent(new EmbeddingRetryRequestedEvent(media.getId()));
        }
    }

    private Subject validateSubjectOwnership(UUID userId, UUID subjectId) {
        return subjectRepository.findByIdAndUserId(subjectId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Subject not found"));
    }

    private void validateObjectKeyOwnership(UUID userId, String objectKey) {
        if (objectKey == null || objectKey.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Object key must not be blank");
        }
        if (objectKey.contains("..") || objectKey.contains("\\") || objectKey.indexOf('\0') >= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid object key path");
        }
        String expectedPrefix = "users/" + userId + "/";
        if (!objectKey.startsWith(expectedPrefix)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Object key does not belong to the authenticated user");
        }
    }

    private void safeDeleteS3Object(String objectKey) {
        try {
            objectStorageService.delete(objectKey);
        } catch (Exception ex) {
            log.warn("Failed to delete invalid S3 object {}: {}", objectKey, ex.getMessage());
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

    private boolean isDocumentType(String sourceType) {
        return DOCUMENT_SOURCE_TYPES.contains(sourceType);
    }

    private record ResolvedType(String sourceType, String contentType) {}

    private ResolvedType resolveType(String sourceType, String contentType, String fileName) {
        String normalizedSource = (sourceType != null && !sourceType.isBlank())
                ? sourceType.trim().toLowerCase(Locale.ROOT)
                : inferSourceType(contentType, fileName);

        if (normalizedSource == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported file type");
        }

        return switch (normalizedSource) {
            case "pdf" -> {
                if (fileName != null && !fileName.isBlank() && !fileName.toLowerCase(Locale.ROOT).endsWith(".pdf")
                        && !MIME_PDF.equalsIgnoreCase(contentType)) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "File does not match PDF type");
                }
                yield new ResolvedType("pdf", MIME_PDF);
            }
            case "docx" -> {
                if (fileName != null && !fileName.isBlank() && !fileName.toLowerCase(Locale.ROOT).endsWith(".docx")
                        && !MIME_DOCX.equalsIgnoreCase(contentType)) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "File does not match DOCX type");
                }
                yield new ResolvedType("docx", MIME_DOCX);
            }
            case "pptx" -> {
                if (fileName != null && !fileName.isBlank() && !fileName.toLowerCase(Locale.ROOT).endsWith(".pptx")
                        && !MIME_PPTX.equalsIgnoreCase(contentType)) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "File does not match PPTX type");
                }
                yield new ResolvedType("pptx", MIME_PPTX);
            }
            case "image" -> {
                String imageMime = resolveImageContentType(contentType, fileName);
                if (imageMime == null) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Only supported image files are allowed");
                }
                yield new ResolvedType("image", imageMime);
            }
            default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported sourceType");
        };
    }

    private String inferSourceType(String contentType, String fileName) {
        String ct = contentType != null ? contentType.trim().toLowerCase(Locale.ROOT) : "";
        String lowerName = fileName != null ? fileName.trim().toLowerCase(Locale.ROOT) : "";

        if (MIME_PDF.equals(ct) || lowerName.endsWith(".pdf")) {
            return "pdf";
        }
        if (MIME_DOCX.equals(ct) || lowerName.endsWith(".docx")) {
            return "docx";
        }
        if (MIME_PPTX.equals(ct) || lowerName.endsWith(".pptx")) {
            return "pptx";
        }
        if (resolveImageContentType(contentType, fileName) != null) {
            return "image";
        }
        return null;
    }

    private boolean matchesMagicBytes(String sourceType, byte[] bytes) {
        if (bytes == null || bytes.length < 4) {
            return false;
        }
        return switch (sourceType) {
            case "pdf" -> bytes.length >= 5
                    && bytes[0] == '%'
                    && bytes[1] == 'P'
                    && bytes[2] == 'D'
                    && bytes[3] == 'F'
                    && bytes[4] == '-';
            case "docx", "pptx" -> bytes[0] == 0x50
                    && bytes[1] == 0x4B
                    && bytes[2] == 0x03
                    && bytes[3] == 0x04;
            case "image" -> isValidImageMagicBytes(bytes);
            default -> false;
        };
    }

    private boolean isValidImageMagicBytes(byte[] bytes) {
        // JPEG: FF D8 FF
        if (bytes.length >= 3
                && (bytes[0] & 0xFF) == 0xFF
                && (bytes[1] & 0xFF) == 0xD8
                && (bytes[2] & 0xFF) == 0xFF) {
            return true;
        }
        // PNG: 89 50 4E 47 0D 0A 1A 0A
        if (bytes.length >= 8
                && (bytes[0] & 0xFF) == 0x89
                && bytes[1] == 'P'
                && bytes[2] == 'N'
                && bytes[3] == 'G'
                && bytes[4] == 0x0D
                && bytes[5] == 0x0A
                && bytes[6] == 0x1A
                && bytes[7] == 0x0A) {
            return true;
        }
        // WEBP: RIFF....WEBP
        if (bytes.length >= 12
                && bytes[0] == 'R' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == 'F'
                && bytes[8] == 'W' && bytes[9] == 'E' && bytes[10] == 'B' && bytes[11] == 'P') {
            return true;
        }
        // HEIC/HEIF: ....ftyp
        if (bytes.length >= 8
                && bytes[4] == 'f' && bytes[5] == 't' && bytes[6] == 'y' && bytes[7] == 'p') {
            return true;
        }
        return false;
    }

    private String resolveImageContentType(String contentType, String fileName) {
        if (contentType != null && !contentType.isBlank()
                && !"application/octet-stream".equalsIgnoreCase(contentType.trim())
                && ALLOWED_IMAGE_MIME_TYPES.contains(contentType.trim().toLowerCase(Locale.ROOT))) {
            return contentType.trim().toLowerCase(Locale.ROOT);
        }

        if (fileName != null && !fileName.isBlank()) {
            String lower = fileName.toLowerCase(Locale.ROOT);
            if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
                return "image/jpeg";
            } else if (lower.endsWith(".png")) {
                return "image/png";
            } else if (lower.endsWith(".webp")) {
                return "image/webp";
            } else if (lower.endsWith(".heic")) {
                return "image/heic";
            } else if (lower.endsWith(".heif")) {
                return "image/heif";
            }

            String guessed = URLConnection.guessContentTypeFromName(fileName);
            if (guessed != null && ALLOWED_IMAGE_MIME_TYPES.contains(guessed.toLowerCase(Locale.ROOT))) {
                return guessed.toLowerCase(Locale.ROOT);
            }
        }

        return null;
    }
}
