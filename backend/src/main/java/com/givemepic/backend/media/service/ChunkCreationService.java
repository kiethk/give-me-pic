package com.givemepic.backend.media.service;

import com.givemepic.backend.media.entity.DocumentChunk;
import com.givemepic.backend.media.entity.MediaBlock;
import com.givemepic.backend.media.entity.OcrResult;
import com.givemepic.backend.media.event.ChunksCreatedEvent;
import com.givemepic.backend.media.repository.DocumentChunkRepository;
import com.givemepic.backend.media.repository.MediaBlockRepository;
import com.givemepic.backend.media.repository.OcrResultRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ChunkCreationService {

    private static final int DEFAULT_CHUNK_MAX_CHARS = 1200;
    private static final int ATOMIC_BLOCK_MAX_CHARS = 2400;
    private static final Set<String> ATOMIC_BLOCK_TYPES = Set.of("equation", "table", "figure");

    private final OcrResultRepository ocrResultRepository;
    private final MediaBlockRepository mediaBlockRepository;
    private final DocumentChunkRepository documentChunkRepository;
    private final ApplicationEventPublisher eventPublisher;

    @Transactional
    public void createChunks(UUID mediaId, UUID ocrResultId) {
        OcrResult ocrResult = ocrResultRepository.findById(ocrResultId).orElse(null);
        if (ocrResult == null) {
            return;
        }

        List<MediaBlock> blocks = mediaBlockRepository.findByMediaIdOrderByPageNumberAscBlockIndexAsc(mediaId);
        List<DocumentChunk> chunks = (blocks != null && !blocks.isEmpty())
                ? buildChunksFromBlocks(mediaId, ocrResultId, blocks)
                : buildLegacyChunks(mediaId, ocrResultId, ocrResult.getRawText());

        if (!chunks.isEmpty()) {
            documentChunkRepository.saveAll(chunks);
            eventPublisher.publishEvent(new ChunksCreatedEvent(mediaId));
        }
    }

    private List<DocumentChunk> buildChunksFromBlocks(UUID mediaId, UUID ocrResultId, List<MediaBlock> blocks) {
        List<DocumentChunk> chunks = new ArrayList<>();
        StringBuilder buffer = new StringBuilder();
        UUID bufferBlockId = null;
        Integer bufferPageNumber = null;

        for (MediaBlock block : blocks) {
            String text = block.getContentMarkdown() != null ? block.getContentMarkdown().trim() : "";
            if (text.isBlank()) {
                continue;
            }

            int page = block.getPageNumber() != null ? block.getPageNumber() : 1;
            String blockType = block.getBlockType() != null ? block.getBlockType().toLowerCase() : "text";

            if (ATOMIC_BLOCK_TYPES.contains(blockType)) {
                flushBlockBuffer(chunks, mediaId, ocrResultId, buffer, bufferBlockId, bufferPageNumber);
                bufferBlockId = null;
                bufferPageNumber = null;

                List<String> pieces = text.length() > ATOMIC_BLOCK_MAX_CHARS
                        ? split(text, ATOMIC_BLOCK_MAX_CHARS)
                        : List.of(text);
                for (String piece : pieces) {
                    if (!piece.isBlank()) {
                        addChunk(chunks, mediaId, ocrResultId, piece, block.getId(), page);
                    }
                }
                continue;
            }

            if (bufferPageNumber != null && bufferPageNumber != page) {
                flushBlockBuffer(chunks, mediaId, ocrResultId, buffer, bufferBlockId, bufferPageNumber);
                bufferBlockId = null;
                bufferPageNumber = null;
            }

            if (text.length() > DEFAULT_CHUNK_MAX_CHARS) {
                flushBlockBuffer(chunks, mediaId, ocrResultId, buffer, bufferBlockId, bufferPageNumber);
                bufferBlockId = null;
                bufferPageNumber = null;

                for (String piece : split(text, DEFAULT_CHUNK_MAX_CHARS)) {
                    if (!piece.isBlank()) {
                        addChunk(chunks, mediaId, ocrResultId, piece, block.getId(), page);
                    }
                }
                continue;
            }

            int separatorLen = buffer.length() > 0 ? 1 : 0;
            if (buffer.length() + separatorLen + text.length() > DEFAULT_CHUNK_MAX_CHARS) {
                flushBlockBuffer(chunks, mediaId, ocrResultId, buffer, bufferBlockId, bufferPageNumber);
                bufferBlockId = null;
                bufferPageNumber = null;
            }

            if (buffer.length() == 0) {
                bufferBlockId = block.getId();
                bufferPageNumber = page;
            } else {
                buffer.append('\n');
            }
            buffer.append(text);
        }

        flushBlockBuffer(chunks, mediaId, ocrResultId, buffer, bufferBlockId, bufferPageNumber);
        return chunks;
    }

    private List<DocumentChunk> buildLegacyChunks(UUID mediaId, UUID ocrResultId, String rawText) {
        if (rawText == null || rawText.isBlank()) {
            return List.of();
        }
        List<String> rawChunks = split(rawText, DEFAULT_CHUNK_MAX_CHARS);
        List<DocumentChunk> chunks = new ArrayList<>();
        for (String content : rawChunks) {
            if (!content.isBlank()) {
                addChunk(chunks, mediaId, ocrResultId, content, null, null);
            }
        }
        return chunks;
    }

    private void flushBlockBuffer(
            List<DocumentChunk> chunks,
            UUID mediaId,
            UUID ocrResultId,
            StringBuilder buffer,
            UUID blockId,
            Integer pageNumber) {
        if (buffer.length() > 0) {
            String content = buffer.toString().trim();
            if (!content.isBlank()) {
                addChunk(chunks, mediaId, ocrResultId, content, blockId, pageNumber);
            }
            buffer.setLength(0);
        }
    }

    private void addChunk(
            List<DocumentChunk> chunks,
            UUID mediaId,
            UUID ocrResultId,
            String content,
            UUID blockId,
            Integer pageNumber) {
        chunks.add(DocumentChunk.builder()
                .mediaId(mediaId)
                .ocrResultId(ocrResultId)
                .chunkIndex(chunks.size())
                .content(content)
                .tokenCount(estimateTokenCount(content))
                .blockId(blockId)
                .pageNumber(pageNumber)
                .build());
    }

    public List<String> split(String rawText, int maxCharacters) {
        List<String> chunks = new ArrayList<>();
        if (rawText == null || rawText.isEmpty()) {
            return chunks;
        }

        String[] lines = rawText.replace("\r\n", "\n").split("\n+");
        StringBuilder current = new StringBuilder();

        for (String line : lines) {
            if (current.length() + line.length() + 1 > maxCharacters) {
                flush(chunks, current);
            }
            if (line.length() > maxCharacters) {
                int start = 0;
                while (start < line.length()) {
                    int end = Math.min(start + maxCharacters, line.length());
                    chunks.add(line.substring(start, end).trim());
                    start = end;
                }
            } else {
                if (current.length() > 0) {
                    current.append("\n");
                }
                current.append(line);
            }
        }
        flush(chunks, current);
        return chunks;
    }

    private void flush(List<String> chunks, StringBuilder current) {
        if (current.length() > 0) {
            chunks.add(current.toString().trim());
            current.setLength(0);
        }
    }

    private int estimateTokenCount(String content) {
        if (content == null) return 0;
        return content.split("\\s+").length;
    }
}
