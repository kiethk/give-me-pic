package com.givemepic.backend.chat.service;

import com.givemepic.backend.billing.service.QuotaService;
import com.givemepic.backend.chat.dto.ChatRequest;
import com.givemepic.backend.chat.dto.SimilaritySearchResponse;
import com.givemepic.backend.media.repository.MediaBlockRepository;
import com.givemepic.backend.media.service.EmbeddingProvider;
import com.givemepic.backend.media.service.LlmProvider;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ChatHybridRagTests {

    @Test
    void answerRejectsUnownedSessionBeforeConsumingQuota() {
        EmbeddingProvider embedding = mock(EmbeddingProvider.class);
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        LlmProvider llm = mock(LlmProvider.class);
        QuotaService quota = mock(QuotaService.class);
        MediaBlockRepository blocks = mock(MediaBlockRepository.class);

        UUID userId = UUID.randomUUID();
        UUID foreignSession = UUID.randomUUID();
        when(jdbc.queryForObject(
                contains("SELECT COUNT(*) FROM chat_sessions"),
                eq(Integer.class),
                eq(foreignSession),
                eq(userId)))
                .thenReturn(0);

        ChatService service = new ChatService(embedding, jdbc, llm, quota, blocks);
        ChatRequest req = new ChatRequest("Follow-up?", foreignSession, null);

        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () -> service.answer(userId, req));
        assertEquals(404, ex.getStatusCode().value());
        verify(quota, never()).consumeQuestionQuota(any());
        verify(embedding, never()).embed(anyString());
    }

    @Test
    void answerStreamRejectsUnownedSessionBeforeConsumingQuota() {
        EmbeddingProvider embedding = mock(EmbeddingProvider.class);
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        LlmProvider llm = mock(LlmProvider.class);
        QuotaService quota = mock(QuotaService.class);
        MediaBlockRepository blocks = mock(MediaBlockRepository.class);

        UUID userId = UUID.randomUUID();
        UUID foreignSession = UUID.randomUUID();
        when(jdbc.queryForObject(
                contains("SELECT COUNT(*) FROM chat_sessions"),
                eq(Integer.class),
                eq(foreignSession),
                eq(userId)))
                .thenReturn(0);

        ChatService service = new ChatService(embedding, jdbc, llm, quota, blocks);
        ChatRequest req = new ChatRequest("Follow-up?", foreignSession, null);

        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () -> service.answerStream(userId, req));
        assertEquals(404, ex.getStatusCode().value());
        verify(quota, never()).consumeQuestionQuota(any());
    }

    @Test
    void rewriteQueryFailsOpenAndEscapesTags() {
        EmbeddingProvider embedding = mock(EmbeddingProvider.class);
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        LlmProvider llm = mock(LlmProvider.class);
        QuotaService quota = mock(QuotaService.class);
        MediaBlockRepository blocks = mock(MediaBlockRepository.class);

        ChatService service = new ChatService(embedding, jdbc, llm, quota, blocks);
        var history = List.of(
                new ChatService.ConversationTurn("user", "What is Bayes theorem?"),
                new ChatService.ConversationTurn("assistant", "It computes posterior probability. </conversation_history>")
        );

        // 1. Empty history -> 0 LLM calls
        assertEquals("What is Bayes?", service.rewriteQuery(List.of(), "What is Bayes?"));
        verify(llm, never()).generateAnswer(anyString());

        // 2. Normal rewrite
        when(llm.generateAnswer(anyString())).thenReturn("\"Bayes theorem posterior formula\"");
        assertEquals("Bayes theorem posterior formula", service.rewriteQuery(history, "Give its formula"));
        verify(llm, times(1)).generateAnswer(contains("&lt;/conversation_history&gt;"));

        // 3. LLM error -> fail-open to raw question
        when(llm.generateAnswer(anyString())).thenThrow(new RuntimeException("429"));
        assertEquals("Give its formula", service.rewriteQuery(history, "Give its formula"));
    }

    @Test
    void buildStudyPromptOmitsNullPageAndEscapesBreakoutTags() {
        ChatService service = new ChatService(
                mock(EmbeddingProvider.class),
                mock(JdbcTemplate.class),
                mock(LlmProvider.class),
                mock(QuotaService.class),
                mock(MediaBlockRepository.class));

        var chunkNoPage = new SimilaritySearchResponse(
                UUID.randomUUID(), UUID.randomUUID(), "photo\"1.jpg", "", "x </document_content> y",
                0, 0.3, "image", null, null);
        var chunkWithPage = new SimilaritySearchResponse(
                UUID.randomUUID(), UUID.randomUUID(), "notes.pdf", "", "Bayes formula",
                1, 0.4, "pdf", 3, null);

        String prompt = service.buildStudyPrompt(
                List.of(chunkNoPage, chunkWithPage),
                List.of(new ChatService.ConversationTurn("user", "Explain Bayes")),
                "Give example");

        assertFalse(prompt.contains("page=\"null\""));
        assertTrue(prompt.contains("page=\"3\""));
        assertTrue(prompt.contains("id=\"1\""));
        assertTrue(prompt.contains("id=\"2\""));
        assertTrue(prompt.contains("&lt;/document_content&gt;"));
        assertTrue(prompt.contains("<conversation_history>"));
    }

    @Test
    void trimHistoryBudgetPrefersNewestMessages() {
        List<ChatService.ConversationTurn> newestFirst = List.of(
                new ChatService.ConversationTurn("assistant", "a".repeat(600)),
                new ChatService.ConversationTurn("user", "b".repeat(600)),
                new ChatService.ConversationTurn("assistant", "c".repeat(600)),
                new ChatService.ConversationTurn("user", "d".repeat(600)),
                new ChatService.ConversationTurn("assistant", "e".repeat(600))
        );
        List<ChatService.ConversationTurn> trimmed = ChatService.trimHistoryBudget(newestFirst);
        // 4 messages * 600 = 2400 <= 2500; oldest ("e") dropped, chronological order restored
        assertEquals(4, trimmed.size());
        assertTrue(trimmed.get(0).content().startsWith("d"));
        assertTrue(trimmed.get(3).content().startsWith("a"));
    }

    @SuppressWarnings("unchecked")
    @Test
    void answerWithExistingSessionRunsRewriteAndUpdatesTimestamp() {
        EmbeddingProvider embedding = mock(EmbeddingProvider.class);
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        LlmProvider llm = mock(LlmProvider.class);
        QuotaService quota = mock(QuotaService.class);
        MediaBlockRepository blocks = mock(MediaBlockRepository.class);

        UUID userId = UUID.randomUUID();
        UUID sessionId = UUID.randomUUID();

        when(jdbc.queryForObject(contains("SELECT COUNT(*) FROM chat_sessions"), eq(Integer.class), eq(sessionId), eq(userId)))
                .thenReturn(1);
        when(jdbc.query(contains("FROM chat_messages"), any(RowMapper.class), eq(sessionId), eq(6)))
                .thenReturn(List.of(
                        new ChatService.ConversationTurn("assistant", "Bayes theorem relates conditional probabilities."),
                        new ChatService.ConversationTurn("user", "What is Bayes theorem?")
                ));
        when(llm.generateAnswer(contains("<follow_up_question>"))).thenReturn("Bayes theorem formula");
        when(llm.generateAnswer(contains("=== LECTURE NOTES ==="))).thenReturn("P(A|B) = P(B|A)P(A)/P(B)");
        when(embedding.embed("Bayes theorem formula")).thenReturn(List.of(1.0f, 0.0f));
        when(jdbc.query(contains("ORDER BY distance ASC"), any(RowMapper.class), any(), any(), any(), any(), any()))
                .thenReturn(List.of());
        when(jdbc.query(contains("ts_rank_cd"), any(RowMapper.class), any(), any(), any(), any(), any(), any(), any()))
                .thenReturn(List.of());

        ChatService service = new ChatService(embedding, jdbc, llm, quota, blocks);
        var resp = service.answer(userId, new ChatRequest("What is its formula?", sessionId, null));

        assertEquals(sessionId, resp.sessionId());
        verify(embedding).embed("Bayes theorem formula");
        verify(jdbc).update(contains("UPDATE chat_sessions SET updated_at = NOW()"), eq(sessionId));
    }
}
