package com.givemepic.backend.chat.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.givemepic.backend.media.service.EmbeddingProvider;
import com.givemepic.backend.media.service.LlmProvider;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class ChatControllerIntegrationTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @MockitoBean
    private EmbeddingProvider embeddingProvider;

    @MockitoBean
    private LlmProvider llmProvider;

    @Test
    void similaritySearchReturnsCorrectResults() throws Exception {
        // Mock embedding provider to return a vector of size 768
        List<Float> queryVector = Stream.generate(() -> 0.1f)
                .limit(768)
                .toList();

        when(embeddingProvider.embed(anyString())).thenReturn(queryVector);

        // Register a user and get cookie
        String email = "chat-" + UUID.randomUUID() + "@example.com";
        MockHttpServletResponse authResponse = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"password123\",\"displayName\":\"Chat User\",\"termsAccepted\":true}"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse();

        Cookie accessCookie = authResponse.getCookie("access_token");

        // Extract user_id from database
        UUID userId = jdbcTemplate.queryForObject("SELECT id FROM users WHERE email = ?", UUID.class, email);

        // Create a subject
        UUID subjectId = UUID.randomUUID();
        jdbcTemplate.update("INSERT INTO subjects (id, user_id, name, color_hex, semester) VALUES (?, ?, ?, ?, ?)",
                subjectId, userId, "Math 101", "#4F46E5", "Fall 2026");

        // Insert media file
        UUID mediaId = UUID.randomUUID();
        jdbcTemplate.update("""
                INSERT INTO media_files (id, user_id, subject_id, file_name, stored_name, content_type, size_bytes, storage_path, url, ocr_status)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, mediaId, userId, subjectId, "lecture1.png", "stored1.png", "image/png", 1024L, "path/1.png", "http://url", "completed");

        // Insert OCR result
        UUID ocrResultId = UUID.randomUUID();
        jdbcTemplate.update("INSERT INTO ocr_results (id, media_id, raw_text, confidence_score, ocr_engine) VALUES (?, ?, ?, ?, ?)",
                ocrResultId, mediaId, "Newton's first law states that an object remains in a state of rest...", 0.95f, "tesseract");

        // Insert document chunk
        UUID chunkId = UUID.randomUUID();
        jdbcTemplate.update("INSERT INTO document_chunks (id, media_id, ocr_result_id, chunk_index, content) VALUES (?, ?, ?, ?, ?)",
                chunkId, mediaId, ocrResultId, 0, "Newton's first law states that an object remains in a state of rest...");

        // Insert chunk embedding
        String vectorLiteral = queryVector.stream().map(String::valueOf).collect(Collectors.joining(",", "[", "]"));
        jdbcTemplate.update("INSERT INTO chunk_embeddings (id, chunk_id, embedding, model_name) VALUES (gen_random_uuid(), ?, ?::vector, ?)",
                chunkId, vectorLiteral, "gemini-embedding-001");

        // Perform similarity search (unfiltered by subject)
        mockMvc.perform(get("/api/chat/similarity-search")
                        .cookie(accessCookie)
                        .param("query", "Newton's first law")
                        .param("limit", "5"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].chunkId").value(chunkId.toString()))
                .andExpect(jsonPath("$[0].mediaId").value(mediaId.toString()))
                .andExpect(jsonPath("$[0].fileName").value("lecture1.png"))
                .andExpect(jsonPath("$[0].content").value("Newton's first law states that an object remains in a state of rest..."))
                .andExpect(jsonPath("$[0].distance").isNumber());

        // Perform similarity search with incorrect subject filter
        UUID otherSubjectId = UUID.randomUUID();
        mockMvc.perform(get("/api/chat/similarity-search")
                        .cookie(accessCookie)
                        .param("query", "Newton's first law")
                        .param("subjectId", otherSubjectId.toString())
                        .param("limit", "5"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isEmpty());

        // Perform similarity search with correct subject filter
        mockMvc.perform(get("/api/chat/similarity-search")
                        .cookie(accessCookie)
                        .param("query", "Newton's first law")
                        .param("subjectId", subjectId.toString())
                        .param("limit", "5"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].chunkId").value(chunkId.toString()));
    }

    @Test
    void citationsIncludeSpatialMetadataForBlockLinkedChunksAndLegacyCompatibility() throws Exception {
        List<Float> queryVector = Stream.generate(() -> 0.15f).limit(768).toList();
        when(embeddingProvider.embed(anyString())).thenReturn(queryVector);
        when(llmProvider.generateAnswer(anyString())).thenReturn("Answer based on figure and legacy notes.");

        String email = "chat-spatial-" + UUID.randomUUID() + "@example.com";
        MockHttpServletResponse authResponse = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"password123\",\"displayName\":\"Spatial User\",\"termsAccepted\":true}"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse();
        Cookie accessCookie = authResponse.getCookie("access_token");
        UUID userId = jdbcTemplate.queryForObject("SELECT id FROM users WHERE email = ?", UUID.class, email);

        UUID subjectId = UUID.randomUUID();
        jdbcTemplate.update("INSERT INTO subjects (id, user_id, name, color_hex, semester) VALUES (?, ?, ?, ?, ?)",
                subjectId, userId, "OS 201", "#4F46E5", "Fall 2026");

        // 1) Block-linked PDF figure chunk
        UUID pdfMediaId = UUID.randomUUID();
        jdbcTemplate.update("""
                INSERT INTO media_files (id, user_id, subject_id, file_name, stored_name, content_type, size_bytes, storage_path, url, ocr_status, source_type, total_page_count, processed_page_count)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, pdfMediaId, userId, subjectId, "os_slides.pdf", "os_slides.pdf", "application/pdf", 2048L, "users/" + userId + "/os_slides.pdf", "http://url", "completed", "pdf", 10, 10);

        UUID pdfOcrId = UUID.randomUUID();
        jdbcTemplate.update("INSERT INTO ocr_results (id, media_id, raw_text, confidence_score, ocr_engine) VALUES (?, ?, ?, ?, ?)",
                pdfOcrId, pdfMediaId, "Scheduler state diagram", 0.96f, "hybrid-yolo-v1");

        UUID blockId = UUID.randomUUID();
        jdbcTemplate.update("""
                INSERT INTO media_blocks (id, media_id, ocr_result_id, page_number, block_index, block_type, bbox_json, cropped_storage_path, content_markdown, ocr_engine, confidence_score)
                VALUES (?, ?, ?, ?, ?, ?, ?::jsonb, ?, ?, ?, ?)
                """, blockId, pdfMediaId, pdfOcrId, 2, 0, "figure", "[0.1, 0.2, 0.8, 0.5]",
                "users/" + userId + "/crops/" + pdfMediaId + "/2_0.png", "### Process State Diagram", "gemini-vision", 0.95f);

        UUID pdfChunkId = UUID.randomUUID();
        jdbcTemplate.update("""
                INSERT INTO document_chunks (id, media_id, ocr_result_id, chunk_index, content, block_id, page_number)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """, pdfChunkId, pdfMediaId, pdfOcrId, 0, "### Process State Diagram", blockId, 2);

        String vectorLiteral = queryVector.stream().map(String::valueOf).collect(Collectors.joining(",", "[", "]"));
        jdbcTemplate.update("INSERT INTO chunk_embeddings (id, chunk_id, embedding, model_name) VALUES (gen_random_uuid(), ?, ?::vector, ?)",
                pdfChunkId, vectorLiteral, "gemini-embedding-001");

        // 2) Legacy image chunk without block_id
        UUID legacyMediaId = UUID.randomUUID();
        jdbcTemplate.update("""
                INSERT INTO media_files (id, user_id, subject_id, file_name, stored_name, content_type, size_bytes, storage_path, url, ocr_status)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, legacyMediaId, userId, subjectId, "whiteboard.jpg", "whiteboard.jpg", "image/jpeg", 1024L, "path/wb.jpg", "http://url", "completed");

        UUID legacyOcrId = UUID.randomUUID();
        jdbcTemplate.update("INSERT INTO ocr_results (id, media_id, raw_text, confidence_score, ocr_engine) VALUES (?, ?, ?, ?, ?)",
                legacyOcrId, legacyMediaId, "Ready queue holds runnable processes.", 0.9f, "gemini-vision");

        UUID legacyChunkId = UUID.randomUUID();
        jdbcTemplate.update("INSERT INTO document_chunks (id, media_id, ocr_result_id, chunk_index, content) VALUES (?, ?, ?, ?, ?)",
                legacyChunkId, legacyMediaId, legacyOcrId, 0, "Ready queue holds runnable processes.");

        jdbcTemplate.update("INSERT INTO chunk_embeddings (id, chunk_id, embedding, model_name) VALUES (gen_random_uuid(), ?, ?::vector, ?)",
                legacyChunkId, vectorLiteral, "gemini-embedding-001");

        String chatResp = mockMvc.perform(post("/api/chat")
                        .cookie(accessCookie)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"question\":\"Explain process states\",\"subjectId\":\"" + subjectId + "\"}"))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();

        ObjectMapper mapper = new ObjectMapper();
        JsonNode chatJson = mapper.readTree(chatResp);
        String sessionId = chatJson.path("sessionId").asText();

        JsonNode pdfCitation = findCitationByChunkId(chatJson.path("citations"), pdfChunkId);
        assertNotNull(pdfCitation);
        assertEquals("pdf", pdfCitation.path("sourceType").asText());
        assertEquals(2, pdfCitation.path("pageNumber").asInt());
        assertEquals(blockId.toString(), pdfCitation.path("blockId").asText());
        assertEquals(0.1, pdfCitation.path("bbox").get(0).asDouble(), 1e-6);
        assertEquals(0.5, pdfCitation.path("bbox").get(3).asDouble(), 1e-6);
        assertEquals("/api/media/" + pdfMediaId + "/blocks/" + blockId + "/crop",
                pdfCitation.path("croppedImageUrl").asText());

        JsonNode legacyCitation = findCitationByChunkId(chatJson.path("citations"), legacyChunkId);
        assertNotNull(legacyCitation);
        assertEquals("image", legacyCitation.path("sourceType").asText());
        assertTrue(legacyCitation.path("pageNumber").isNull());
        assertTrue(legacyCitation.path("blockId").isNull());
        assertTrue(legacyCitation.path("bbox").isNull());
        assertTrue(legacyCitation.path("croppedImageUrl").isNull());

        // Verify prompt injection delimiters were sent to LlmProvider
        ArgumentCaptor<String> promptCaptor = ArgumentCaptor.forClass(String.class);
        verify(llmProvider, atLeastOnce()).generateAnswer(promptCaptor.capture());
        String answerPrompt = promptCaptor.getAllValues().stream()
                .filter(p -> p.contains("Process State Diagram"))
                .findFirst()
                .orElseThrow();
        assertTrue(answerPrompt.contains("<document_content"));
        assertTrue(answerPrompt.contains("</document_content>"));

        // Verify persisted chat history citations also include spatial metadata
        String historyResp = mockMvc.perform(get("/api/chat/sessions/" + sessionId + "/messages")
                        .cookie(accessCookie))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        JsonNode historyMessages = mapper.readTree(historyResp);
        JsonNode historyPdfCitation = findCitationByChunkId(historyMessages.get(1).path("citations"), pdfChunkId);
        assertNotNull(historyPdfCitation);
        assertEquals(2, historyPdfCitation.path("pageNumber").asInt());
        assertEquals("/api/media/" + pdfMediaId + "/blocks/" + blockId + "/crop",
                historyPdfCitation.path("croppedImageUrl").asText());
    }

    private JsonNode findCitationByChunkId(JsonNode citationsArray, UUID chunkId) {
        String target = chunkId.toString();
        for (JsonNode item : citationsArray) {
            if (target.equals(item.path("chunkId").asText())) {
                return item;
            }
        }
        return null;
    }
}
