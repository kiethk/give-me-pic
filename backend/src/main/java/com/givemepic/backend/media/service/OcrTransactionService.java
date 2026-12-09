package com.givemepic.backend.media.service;

import com.givemepic.backend.media.entity.Media;
import com.givemepic.backend.media.entity.OcrResult;
import com.givemepic.backend.media.event.OcrCompletedEvent;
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

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class OcrTransactionService {

    private static final Logger log = LoggerFactory.getLogger(OcrTransactionService.class);
    private static final long RECENT_SUBJECT_WINDOW_SECONDS = 15 * 60L;

    private final MediaRepository mediaRepository;
    private final OcrResultRepository ocrResultRepository;
    private final ObjectStorageService objectStorageService;
    private final OcrEngine ocrEngine;
    private final SubjectSuggestionService subjectSuggestionService;
    private final ApplicationEventPublisher eventPublisher;

    @Transactional
    public void process(UUID mediaId) {
        Media media = mediaRepository.findById(mediaId).orElse(null);
        if (media == null) {
            return;
        }

        media.setOcrStatus("processing");
        media.setOcrError(null);
        mediaRepository.save(media);

        try {
            byte[] content = objectStorageService.download(media.getStoragePath());
            String rawText = ocrEngine.extractText(content, media.getContentType(), media.getFileName());

            OcrResult result = ocrResultRepository.findByMediaId(mediaId)
                    .orElseGet(() -> OcrResult.builder()
                            .mediaId(mediaId)
                            .ocrEngine(ocrEngine.name())
                            .build());
            result.setRawText(rawText);
            result.setErrorMessage(null);
            result.setProcessedAt(Instant.now());
            OcrResult savedResult = ocrResultRepository.save(result);

            media.setOcrStatus("completed");
            media.setOcrError(null);
            classifySubjectIfPending(media, rawText);
            eventPublisher.publishEvent(new OcrCompletedEvent(mediaId, savedResult.getId()));
        } catch (Throwable ex) {
            media.setOcrStatus("failed");
            media.setOcrError(ex.getMessage() != null ? ex.getMessage() : ex.getClass().getSimpleName());
            if (media.getSubjectId() == null && "pending".equals(media.getClassificationStatus())) {
                media.setClassificationStatus("unassigned");
            }

            OcrResult result = ocrResultRepository.findByMediaId(mediaId)
                    .orElseGet(() -> OcrResult.builder()
                            .mediaId(mediaId)
                            .ocrEngine(ocrEngine.name())
                            .build());
            result.setErrorMessage(ex.getMessage());
            result.setProcessedAt(Instant.now());
            ocrResultRepository.save(result);
        }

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
}
