package com.givemepic.backend.studio.service;

import com.givemepic.backend.media.entity.Media;
import com.givemepic.backend.media.entity.MediaBlock;
import com.givemepic.backend.media.entity.OcrResult;
import com.givemepic.backend.media.repository.MediaBlockRepository;
import com.givemepic.backend.media.repository.MediaRepository;
import com.givemepic.backend.media.repository.OcrResultRepository;
import com.givemepic.backend.subject.entity.Subject;
import com.givemepic.backend.subject.repository.SubjectRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class StudioContextBuilder {

    public static final int MAX_CONTEXT_CHARS = 40_000;
    public static final int MAX_SOURCE_MEDIA = 20;

    private static final int MIN_TRUNCATED_BODY_CHARS = 120;
    private static final Set<String> RESERVED_BLOCK_TYPES = Set.of("title", "equation", "figure");
    private static final Pattern DOCUMENT_CONTENT_TAG_PATTERN =
            Pattern.compile("(?i)</?document_content\\b");

    private final SubjectRepository subjectRepository;
    private final MediaRepository mediaRepository;
    private final MediaBlockRepository mediaBlockRepository;
    private final OcrResultRepository ocrResultRepository;

    public record OwnedBlockRef(
            UUID mediaId,
            UUID blockId,
            String fileName,
            String sourceType,
            Integer pageNumber,
            String blockType,
            String croppedStoragePath,
            List<Double> bbox
    ) {
    }

    public record StudioPromptContext(
            String formattedContext,
            Map<String, OwnedBlockRef> refMap,
            List<UUID> resolvedMediaIds
    ) {
    }

    private record CandidateBlock(
            Media media,
            UUID blockId,
            int pageNumber,
            int orderIndex,
            String blockType,
            String croppedStoragePath,
            List<Double> bbox,
            String bodyText
    ) {
    }

    @Transactional(readOnly = true)
    public StudioPromptContext build(UUID userId, UUID subjectId, List<UUID> requestedMediaIds) {
        validateActiveSubject(userId, subjectId);
        List<Media> selectedMedia = resolveOwnedCompletedMedia(userId, subjectId, requestedMediaIds);
        return assembleContext(selectedMedia);
    }

    @Transactional(readOnly = true)
    public List<UUID> validateAndResolveMediaIds(UUID userId, UUID subjectId, List<UUID> requestedMediaIds) {
        validateActiveSubject(userId, subjectId);
        List<Media> selectedMedia = resolveOwnedCompletedMedia(userId, subjectId, requestedMediaIds);
        return selectedMedia.stream().map(Media::getId).toList();
    }

    private void validateActiveSubject(UUID userId, UUID subjectId) {
        if (subjectId == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "subjectId is required");
        }
        Subject subject = subjectRepository.findByIdAndUserId(subjectId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Subject not found"));
        if (!Boolean.FALSE.equals(subject.getArchived())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cannot generate study materials for an archived subject");
        }
    }

    private List<Media> resolveOwnedCompletedMedia(UUID userId, UUID subjectId, List<UUID> requestedMediaIds) {
        List<Media> selected;
        if (requestedMediaIds != null && !requestedMediaIds.isEmpty()) {
            List<UUID> distinctIds = requestedMediaIds.stream().distinct().toList();
            if (requestedMediaIds.size() > MAX_SOURCE_MEDIA) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "At most " + MAX_SOURCE_MEDIA + " source media items may be selected"
                );
            }
            List<Media> matched = mediaRepository.findByIdInAndUserIdAndSubjectId(distinctIds, userId, subjectId);
            if (matched.size() != distinctIds.size()) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "One or more selected media items do not belong to this subject"
                );
            }
            Map<UUID, Media> byId = matched.stream()
                    .collect(Collectors.toMap(Media::getId, Function.identity()));
            selected = distinctIds.stream().map(byId::get).toList();
        } else {
            selected = mediaRepository.findTop20ByUserIdAndSubjectIdAndOcrStatusOrderByCreatedAtDesc(
                    userId, subjectId, "completed");
            if (selected.isEmpty()) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "No completed study notes found in this subject"
                );
            }
        }

        for (Media media : selected) {
            if (!"completed".equalsIgnoreCase(media.getOcrStatus())) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "All selected media items must have completed OCR processing"
                );
            }
        }
        return selected;
    }

    private StudioPromptContext assembleContext(List<Media> selectedMedia) {
        List<UUID> resolvedMediaIds = selectedMedia.stream().map(Media::getId).toList();
        Map<UUID, Media> mediaById = selectedMedia.stream()
                .collect(Collectors.toMap(Media::getId, Function.identity(), (a, b) -> a, LinkedHashMap::new));

        List<MediaBlock> allBlocks = mediaBlockRepository
                .findByMediaIdInOrderByMediaIdAscPageNumberAscBlockIndexAsc(resolvedMediaIds);
        Map<UUID, List<MediaBlock>> blocksByMedia = allBlocks.stream()
                .collect(Collectors.groupingBy(MediaBlock::getMediaId));

        List<UUID> mediaWithoutBlocks = resolvedMediaIds.stream()
                .filter(id -> blocksByMedia.getOrDefault(id, List.of()).isEmpty())
                .toList();

        Map<UUID, OcrResult> ocrByMedia = mediaWithoutBlocks.isEmpty()
                ? Map.of()
                : ocrResultRepository.findByMediaIdIn(mediaWithoutBlocks).stream()
                        .collect(Collectors.toMap(OcrResult::getMediaId, Function.identity()));

        List<CandidateBlock> reservedCandidates = new ArrayList<>();
        Map<UUID, List<CandidateBlock>> generalCandidatesByMedia = new LinkedHashMap<>();

        for (UUID mediaId : resolvedMediaIds) {
            Media media = mediaById.get(mediaId);
            List<MediaBlock> mediaBlocks = blocksByMedia.getOrDefault(mediaId, List.of());
            if (!mediaBlocks.isEmpty()) {
                for (MediaBlock block : mediaBlocks) {
                    String content = block.getContentMarkdown() != null ? block.getContentMarkdown().trim() : "";
                    boolean hasCrop = block.getCroppedStoragePath() != null && !block.getCroppedStoragePath().isBlank();
                    if (content.isEmpty() && !hasCrop) {
                        continue;
                    }
                    String blockType = block.getBlockType() != null ? block.getBlockType().toLowerCase() : "text";
                    String safeBody = content.isEmpty() ? "[Diagram figure]" : escapeUntrustedTags(content);
                    CandidateBlock candidate = new CandidateBlock(
                            media,
                            block.getId(),
                            block.getPageNumber() != null ? block.getPageNumber() : 1,
                            block.getBlockIndex() != null ? block.getBlockIndex() : 0,
                            blockType,
                            hasCrop ? block.getCroppedStoragePath() : null,
                            block.getBboxJson(),
                            safeBody
                    );
                    if (RESERVED_BLOCK_TYPES.contains(blockType)) {
                        reservedCandidates.add(candidate);
                    } else {
                        generalCandidatesByMedia.computeIfAbsent(mediaId, k -> new ArrayList<>()).add(candidate);
                    }
                }
            } else {
                OcrResult ocr = ocrByMedia.get(mediaId);
                String rawText = ocr != null && ocr.getRawText() != null ? ocr.getRawText().trim() : "";
                if (!rawText.isEmpty()) {
                    CandidateBlock fallbackCandidate = new CandidateBlock(
                            media,
                            null,
                            1,
                            0,
                            "text",
                            null,
                            null,
                            escapeUntrustedTags(rawText)
                    );
                    generalCandidatesByMedia.computeIfAbsent(mediaId, k -> new ArrayList<>()).add(fallbackCandidate);
                }
            }
        }

        if (reservedCandidates.isEmpty() && generalCandidatesByMedia.isEmpty()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Selected notes contain no extracted text to generate study materials"
            );
        }

        List<CandidateBlock> prioritizedOrder = new ArrayList<>(reservedCandidates);
        // Round-robin general blocks across selected media so one long document does not starve others.
        int round = 0;
        boolean addedAny;
        do {
            addedAny = false;
            for (UUID mediaId : resolvedMediaIds) {
                List<CandidateBlock> mediaGeneral = generalCandidatesByMedia.get(mediaId);
                if (mediaGeneral != null && round < mediaGeneral.size()) {
                    prioritizedOrder.add(mediaGeneral.get(round));
                    addedAny = true;
                }
            }
            round++;
        } while (addedAny);

        StringBuilder contextBuilder = new StringBuilder();
        Map<String, OwnedBlockRef> refMap = new LinkedHashMap<>();
        int refCounter = 1;

        for (CandidateBlock candidate : prioritizedOrder) {
            if (contextBuilder.length() >= MAX_CONTEXT_CHARS) {
                break;
            }

            String refId = "B" + refCounter;
            String openTag = buildOpenTag(refId, candidate);
            String closeTag = "</document_content>";
            String separator = contextBuilder.isEmpty() ? "" : "\n\n";

            int overhead = separator.length() + openTag.length() + 2 + closeTag.length();
            int remaining = MAX_CONTEXT_CHARS - contextBuilder.length();
            if (remaining <= overhead + MIN_TRUNCATED_BODY_CHARS) {
                // If reserved figure/equation/title still has a small body, try fitting exact length without truncation.
                int exactLength = overhead + candidate.bodyText().length();
                if (exactLength > remaining) {
                    continue;
                }
            }

            String bodyToInclude = candidate.bodyText();
            if (overhead + bodyToInclude.length() > remaining) {
                int maxBodyLen = remaining - overhead;
                if (maxBodyLen < MIN_TRUNCATED_BODY_CHARS) {
                    continue;
                }
                bodyToInclude = bodyToInclude.substring(0, maxBodyLen);
            }

            contextBuilder.append(separator)
                    .append(openTag)
                    .append('\n')
                    .append(bodyToInclude)
                    .append('\n')
                    .append(closeTag);

            refMap.put(refId, new OwnedBlockRef(
                    candidate.media().getId(),
                    candidate.blockId(),
                    candidate.media().getFileName(),
                    candidate.media().getSourceType() != null ? candidate.media().getSourceType() : "image",
                    candidate.pageNumber(),
                    candidate.blockType(),
                    candidate.croppedStoragePath(),
                    candidate.bbox()
            ));
            refCounter++;
        }

        if (refMap.isEmpty()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Selected notes contain no usable content within context limits"
            );
        }

        return new StudioPromptContext(contextBuilder.toString(), refMap, resolvedMediaIds);
    }

    private String buildOpenTag(String refId, CandidateBlock candidate) {
        StringBuilder tag = new StringBuilder();
        tag.append("<document_content ref=\"").append(refId).append('"')
                .append(" mediaId=\"").append(candidate.media().getId()).append('"')
                .append(" source=\"").append(sanitizeAttribute(candidate.media().getFileName())).append('"')
                .append(" sourceType=\"").append(sanitizeAttribute(candidate.media().getSourceType())).append('"')
                .append(" page=\"").append(candidate.pageNumber()).append('"')
                .append(" type=\"").append(sanitizeAttribute(candidate.blockType())).append('"');
        if (candidate.croppedStoragePath() != null) {
            tag.append(" hasCrop=\"true\"");
        }
        tag.append('>');
        return tag.toString();
    }

    private static String escapeUntrustedTags(String input) {
        return DOCUMENT_CONTENT_TAG_PATTERN.matcher(input).replaceAll(match ->
                match.group().startsWith("</") ? "&lt;/document_content" : "&lt;document_content");
    }

    private static String sanitizeAttribute(String value) {
        if (value == null) {
            return "";
        }
        return value.replaceAll("[\"<>&\\r\\n]+", " ").trim();
    }
}
