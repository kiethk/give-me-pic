package com.givemepic.backend.media.service;

import com.givemepic.backend.media.entity.DocumentChunk;
import com.givemepic.backend.media.repository.DocumentChunkRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class EmbeddingServiceTests {

    @Mock
    private DocumentChunkRepository documentChunkRepository;

    @Mock
    private EmbeddingProvider embeddingProvider;

    @Mock
    private JdbcTemplate jdbcTemplate;

    @InjectMocks
    private EmbeddingService embeddingService;

    @Test
    void embedMediaUsesSingleBatchCallForMultipleChunks() {
        UUID mediaId = UUID.randomUUID();
        DocumentChunk c1 = DocumentChunk.builder().id(UUID.randomUUID()).mediaId(mediaId).content("Chunk one").chunkIndex(0).build();
        DocumentChunk c2 = DocumentChunk.builder().id(UUID.randomUUID()).mediaId(mediaId).content("Chunk two").chunkIndex(1).build();

        when(documentChunkRepository.findByMediaIdOrderByChunkIndexAsc(mediaId)).thenReturn(List.of(c1, c2));
        when(embeddingProvider.modelName()).thenReturn("gemini-embedding-001");
        when(embeddingProvider.embedBatch(List.of("Chunk one", "Chunk two")))
                .thenReturn(List.of(List.of(0.5f, 0.5f), List.of(0.6f, 0.4f)));

        int count = embeddingService.embedMedia(mediaId);

        assertEquals(2, count);
        verify(embeddingProvider, times(1)).embedBatch(anyList());
        verify(embeddingProvider, never()).embed(anyString());
    }

    @Test
    void embedMediaFailsFastOn429WithoutPerChunkRetryStorm() {
        UUID mediaId = UUID.randomUUID();
        DocumentChunk c1 = DocumentChunk.builder().id(UUID.randomUUID()).mediaId(mediaId).content("Chunk one").chunkIndex(0).build();
        DocumentChunk c2 = DocumentChunk.builder().id(UUID.randomUUID()).mediaId(mediaId).content("Chunk two").chunkIndex(1).build();

        when(documentChunkRepository.findByMediaIdOrderByChunkIndexAsc(mediaId)).thenReturn(List.of(c1, c2));
        when(embeddingProvider.embedBatch(List.of("Chunk one", "Chunk two")))
                .thenThrow(new IllegalStateException("Gemini batch embedding failed with 429 after 3 retries"));

        int count = embeddingService.embedMedia(mediaId);

        assertEquals(0, count);
        verify(embeddingProvider, times(1)).embedBatch(anyList());
        verify(embeddingProvider, never()).embed(anyString());
    }
}
