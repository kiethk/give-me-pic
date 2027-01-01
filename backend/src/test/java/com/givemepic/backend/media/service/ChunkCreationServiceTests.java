package com.givemepic.backend.media.service;

import com.givemepic.backend.media.entity.DocumentChunk;
import com.givemepic.backend.media.entity.MediaBlock;
import com.givemepic.backend.media.entity.OcrResult;
import com.givemepic.backend.media.repository.DocumentChunkRepository;
import com.givemepic.backend.media.repository.MediaBlockRepository;
import com.givemepic.backend.media.repository.MediaRepository;
import com.givemepic.backend.media.repository.OcrResultRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ChunkCreationServiceTests {

    @Mock
    private OcrResultRepository ocrResultRepository;

    @Mock
    private MediaBlockRepository mediaBlockRepository;

    @Mock
    private DocumentChunkRepository documentChunkRepository;

    @Mock
    private MediaRepository mediaRepository;

    @Mock
    private ApplicationEventPublisher eventPublisher;

    @InjectMocks
    private ChunkCreationService chunkCreationService;

    @Test
    void splitKeepsLinesTogetherUntilCharacterLimit() {
        List<String> chunks = chunkCreationService.split("First line.\nSecond line.", 20);

        assertEquals(2, chunks.size());
        assertEquals("First line.", chunks.get(0));
        assertEquals("Second line.", chunks.get(1));
    }

    @Test
    void splitBreaksLongTextIntoBoundedChunks() {
        List<String> chunks = chunkCreationService.split("abcdefghijabcdefghijabcdefghij", 10);

        assertEquals(3, chunks.size());
        assertTrue(chunks.stream().allMatch(chunk -> chunk.length() <= 10));
    }

    @Test
    void createChunksIgnoresEmptyOcrText() {
        UUID resultId = UUID.randomUUID();
        when(ocrResultRepository.findById(resultId)).thenReturn(Optional.of(OcrResult.builder()
                .id(resultId)
                .mediaId(UUID.randomUUID())
                .rawText(" ")
                .ocrEngine("test")
                .build()));

        chunkCreationService.createChunks(UUID.randomUUID(), resultId);

        verify(documentChunkRepository, never()).saveAll(anyList());
    }

    @Test
    @SuppressWarnings("unchecked")
    void createsBlockAwareChunksKeepingEquationsAndFiguresAtomic() {
        UUID mediaId = UUID.randomUUID();
        UUID ocrResultId = UUID.randomUUID();
        UUID titleId = UUID.randomUUID();
        UUID textId = UUID.randomUUID();
        UUID equationId = UUID.randomUUID();
        UUID figureId = UUID.randomUUID();

        when(ocrResultRepository.findById(ocrResultId)).thenReturn(Optional.of(OcrResult.builder()
                .id(ocrResultId)
                .mediaId(mediaId)
                .rawText("## Chapter 2\nDistributed locks prevent race conditions.")
                .ocrEngine("hybrid-yolo-v1")
                .build()));

        MediaBlock titleBlock = MediaBlock.builder()
                .id(titleId)
                .mediaId(mediaId)
                .ocrResultId(ocrResultId)
                .pageNumber(2)
                .blockIndex(0)
                .blockType("title")
                .contentMarkdown("## Chapter 2")
                .ocrEngine("paddleocr")
                .build();
        MediaBlock textBlock = MediaBlock.builder()
                .id(textId)
                .mediaId(mediaId)
                .ocrResultId(ocrResultId)
                .pageNumber(2)
                .blockIndex(1)
                .blockType("text")
                .contentMarkdown("Distributed locks prevent race conditions.")
                .ocrEngine("paddleocr")
                .build();
        MediaBlock equationBlock = MediaBlock.builder()
                .id(equationId)
                .mediaId(mediaId)
                .ocrResultId(ocrResultId)
                .pageNumber(2)
                .blockIndex(2)
                .blockType("equation")
                .contentMarkdown("$$T(n) = 2T(n/2) + O(n)$$")
                .ocrEngine("gemini-vision")
                .build();
        MediaBlock figureBlock = MediaBlock.builder()
                .id(figureId)
                .mediaId(mediaId)
                .ocrResultId(ocrResultId)
                .pageNumber(2)
                .blockIndex(3)
                .blockType("figure")
                .contentMarkdown("### Raft Diagram")
                .croppedStoragePath("users/u1/crops/" + mediaId + "/2_3.png")
                .ocrEngine("gemini-vision")
                .build();

        when(mediaBlockRepository.findByMediaIdOrderByPageNumberAscBlockIndexAsc(mediaId))
                .thenReturn(List.of(titleBlock, textBlock, equationBlock, figureBlock));

        chunkCreationService.createChunks(mediaId, ocrResultId);

        ArgumentCaptor<List<DocumentChunk>> captor = ArgumentCaptor.forClass(List.class);
        verify(documentChunkRepository).saveAll(captor.capture());

        List<DocumentChunk> saved = captor.getValue();
        assertEquals(3, saved.size());
        assertEquals(2, saved.get(0).getPageNumber());
        assertEquals(titleId, saved.get(0).getBlockId());
        assertTrue(saved.get(0).getContent().contains("Distributed locks"));

        assertEquals(2, saved.get(1).getPageNumber());
        assertEquals(equationId, saved.get(1).getBlockId());
        assertEquals("$$T(n) = 2T(n/2) + O(n)$$", saved.get(1).getContent());

        assertEquals(2, saved.get(2).getPageNumber());
        assertEquals(figureId, saved.get(2).getBlockId());
        assertEquals("### Raft Diagram", saved.get(2).getContent());
    }

    @Test
    @SuppressWarnings("unchecked")
    void addsSamePageOverlapBetweenAdjacentTextChunksWithoutOverflowingLimit() {
        UUID mediaId = UUID.randomUUID();
        UUID ocrResultId = UUID.randomUUID();
        when(ocrResultRepository.findById(ocrResultId)).thenReturn(Optional.of(OcrResult.builder()
                .id(ocrResultId)
                .mediaId(mediaId)
                .rawText("long text")
                .ocrEngine("hybrid-yolo-v1")
                .build()));

        String block1Text = "Alpha sentence. ".repeat(45).trim(); // ~719 chars
        String block2Text = "Beta sentence. ".repeat(45).trim();  // ~674 chars -> forces flush + overlap

        MediaBlock b1 = MediaBlock.builder()
                .id(UUID.randomUUID()).mediaId(mediaId).ocrResultId(ocrResultId)
                .pageNumber(1).blockIndex(0).blockType("text").contentMarkdown(block1Text).ocrEngine("native-pdf").build();
        MediaBlock b2 = MediaBlock.builder()
                .id(UUID.randomUUID()).mediaId(mediaId).ocrResultId(ocrResultId)
                .pageNumber(1).blockIndex(1).blockType("text").contentMarkdown(block2Text).ocrEngine("native-pdf").build();

        when(mediaBlockRepository.findByMediaIdOrderByPageNumberAscBlockIndexAsc(mediaId))
                .thenReturn(List.of(b1, b2));

        chunkCreationService.createChunks(mediaId, ocrResultId);

        ArgumentCaptor<List<DocumentChunk>> captor = ArgumentCaptor.forClass(List.class);
        verify(documentChunkRepository).saveAll(captor.capture());

        List<DocumentChunk> saved = captor.getValue();
        assertEquals(2, saved.size());
        assertTrue(saved.get(1).getContent().startsWith("Alpha sentence."));
        assertTrue(saved.get(1).getContent().contains("Beta sentence."));
        assertTrue(saved.get(1).getContent().length() <= 1200);
    }

    @Test
    void marksEmbeddingCompletedWhenOcrProducesNoChunkableText() {
        UUID mediaId = UUID.randomUUID();
        UUID ocrResultId = UUID.randomUUID();
        when(ocrResultRepository.findById(ocrResultId)).thenReturn(Optional.of(OcrResult.builder()
                .id(ocrResultId)
                .mediaId(mediaId)
                .rawText("   ")
                .ocrEngine("hybrid-yolo-v1")
                .build()));
        when(mediaBlockRepository.findByMediaIdOrderByPageNumberAscBlockIndexAsc(mediaId))
                .thenReturn(List.of());

        chunkCreationService.createChunks(mediaId, ocrResultId);

        verify(documentChunkRepository, never()).saveAll(anyList());
        verify(mediaRepository).markEmbeddingCompleted(mediaId);
    }
}