package com.givemepic.backend.media.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.givemepic.backend.common.ai.GeminiClientSupport;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.http.HttpMethod.POST;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class GeminiLlmProviderStreamingTests {

    @Test
    void streamAnswerParsesSseChunksAndDispatchesToCallbacks() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://example.test");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        RestClient restClient = builder.build();

        String sseBody = """
                data: {"candidates":[{"content":{"parts":[{"text":"Hello "}]}}]}

                data: {"candidates":[{"content":{"parts":[{"text":"world!"}]}}]}

                """;

        server.expect(requestTo("https://example.test/models/gemini-model:streamGenerateContent?alt=sse&key=test-key"))
                .andExpect(method(POST))
                .andRespond(withSuccess(sseBody, MediaType.TEXT_EVENT_STREAM));

        GeminiLlmProvider provider = new GeminiLlmProvider(restClient, "test-key", "gemini-model");

        List<String> chunks = new ArrayList<>();
        AtomicBoolean completed = new AtomicBoolean(false);
        AtomicReference<Throwable> error = new AtomicReference<>();

        provider.streamAnswer(
                "test prompt",
                chunks::add,
                () -> completed.set(true),
                error::set
        );

        server.verify();
        assertEquals(List.of("Hello ", "world!"), chunks);
        assertTrue(completed.get());
        assertNull(error.get());
    }

    @Test
    void streamAnswerDispatchesErrorWhenHttpFails() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://example.test");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        RestClient restClient = builder.build();

        server.expect(requestTo("https://example.test/models/gemini-model:streamGenerateContent?alt=sse&key=test-key"))
                .andExpect(method(POST))
                .andRespond(withStatus(HttpStatus.BAD_REQUEST));

        GeminiLlmProvider provider = new GeminiLlmProvider(restClient, "test-key", "gemini-model");

        List<String> chunks = new ArrayList<>();
        AtomicBoolean completed = new AtomicBoolean(false);
        AtomicReference<Throwable> error = new AtomicReference<>();

        provider.streamAnswer(
                "test prompt",
                chunks::add,
                () -> completed.set(true),
                error::set
        );

        server.verify();
        assertTrue(chunks.isEmpty());
        assertFalse(completed.get());
        assertNotNull(error.get());
    }

    @Test
    void streamAndGenerateForwardProxySecretHeaderWhenConfigured() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://frontend.example.test/ai-proxy/v1beta");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        RestClient restClient = builder.build();

        String sseBody = """
                data: {"candidates":[{"content":{"parts":[{"text":"Proxy "}]}}]}

                data: {"candidates":[{"content":{"parts":[{"text":"OK"}]}}]}

                """;

        server.expect(requestTo("https://frontend.example.test/ai-proxy/v1beta/models/gemini-3.1-flash-lite:streamGenerateContent?alt=sse&key=proxy-key"))
                .andExpect(method(POST))
                .andExpect(header(GeminiClientSupport.PROXY_SECRET_HEADER, "secret-123"))
                .andExpect(content().json("{\"contents\":[{\"role\":\"user\",\"parts\":[{\"text\":\"stream prompt\"}]}]}"))
                .andRespond(withSuccess(sseBody, MediaType.TEXT_EVENT_STREAM));

        server.expect(requestTo("https://frontend.example.test/ai-proxy/v1beta/models/gemini-3.1-flash-lite:generateContent?key=proxy-key"))
                .andExpect(method(POST))
                .andExpect(header(GeminiClientSupport.PROXY_SECRET_HEADER, "secret-123"))
                .andExpect(content().json("{\"contents\":[{\"role\":\"user\",\"parts\":[{\"text\":\"sync prompt\"}]}]}"))
                .andRespond(withSuccess("{\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"Sync answer\"}]}}]}", MediaType.APPLICATION_JSON));

        GeminiLlmProvider provider = new GeminiLlmProvider(
                new GeminiClientSupport(restClient, "proxy-key", "secret-123"),
                "proxy-key",
                "gemini-3.1-flash-lite",
                new ObjectMapper());

        List<String> chunks = new ArrayList<>();
        AtomicBoolean completed = new AtomicBoolean(false);
        AtomicReference<Throwable> error = new AtomicReference<>();

        provider.streamAnswer("stream prompt", chunks::add, () -> completed.set(true), error::set);
        String syncAnswer = provider.generateAnswer("sync prompt");

        server.verify();
        assertEquals(List.of("Proxy ", "OK"), chunks);
        assertTrue(completed.get());
        assertNull(error.get());
        assertEquals("Sync answer", syncAnswer);
    }

    @Test
    void generateJsonBuffersStreamedSseChunksAndSendsJsonMimeType() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://frontend.example.test/ai-proxy/v1beta");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        RestClient restClient = builder.build();

        String sseBody = """
                data: {"candidates":[{"content":{"parts":[{"text":"{\\"title\\":\\"Calculus\\","}]}}]}

                data: {"candidates":[{"content":{"parts":[{"text":"\\"sections\\":[]}"}]},"finishReason":"STOP"}]}

                """;

        server.expect(requestTo("https://frontend.example.test/ai-proxy/v1beta/models/gemini-studio-test:streamGenerateContent?alt=sse&key=proxy-key"))
                .andExpect(method(POST))
                .andExpect(header(GeminiClientSupport.PROXY_SECRET_HEADER, "secret-123"))
                .andExpect(content().json("""
                        {
                          "contents":[{"role":"user","parts":[{"text":"json prompt"}]}],
                          "generationConfig":{
                            "responseMimeType":"application/json",
                            "temperature":0.3,
                            "maxOutputTokens":4096
                          }
                        }
                        """))
                .andRespond(withSuccess(sseBody, MediaType.TEXT_EVENT_STREAM));

        GeminiLlmProvider provider = new GeminiLlmProvider(
                new GeminiClientSupport(restClient, "proxy-key", "secret-123"),
                "proxy-key",
                "gemini-chat-model",
                "gemini-studio-test",
                new ObjectMapper());

        String json = provider.generateJson("json prompt");

        server.verify();
        assertEquals("{\"title\":\"Calculus\",\"sections\":[]}", json);
    }

    @Test
    void generateJsonFailsCleanlyOnMaxTokensOrSafetyFinishReason() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://example.test");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        RestClient restClient = builder.build();

        String maxTokensSse = """
                data: {"candidates":[{"content":{"parts":[{"text":"{\\"partial\\":"}]},"finishReason":"MAX_TOKENS"}]}

                """;
        String safetySse = """
                data: {"candidates":[{"finishReason":"SAFETY"}]}

                """;

        server.expect(requestTo("https://example.test/models/gemini-studio-test:streamGenerateContent?alt=sse&key=test-key"))
                .andExpect(method(POST))
                .andRespond(withSuccess(maxTokensSse, MediaType.TEXT_EVENT_STREAM));

        server.expect(requestTo("https://example.test/models/gemini-studio-test:streamGenerateContent?alt=sse&key=test-key"))
                .andExpect(method(POST))
                .andRespond(withSuccess(safetySse, MediaType.TEXT_EVENT_STREAM));

        GeminiLlmProvider provider = new GeminiLlmProvider(
                new GeminiClientSupport(restClient, "test-key", ""),
                "test-key",
                "gemini-chat-model",
                "gemini-studio-test",
                new ObjectMapper());

        IllegalStateException maxTokensEx = assertThrows(IllegalStateException.class, () -> provider.generateJson("p1"));
        assertTrue(maxTokensEx.getMessage().contains("MAX_TOKENS"));

        IllegalStateException safetyEx = assertThrows(IllegalStateException.class, () -> provider.generateJson("p2"));
        assertTrue(safetyEx.getMessage().contains("SAFETY"));

        server.verify();
    }

    @Test
    void generateJsonRetries429RespectingRetryAfterHeader() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://example.test");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        RestClient restClient = builder.build();

        HttpHeaders retryHeaders = new HttpHeaders();
        retryHeaders.add("Retry-After", "0");

        server.expect(requestTo("https://example.test/models/gemini-studio-test:streamGenerateContent?alt=sse&key=test-key"))
                .andExpect(method(POST))
                .andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS).headers(retryHeaders));

        server.expect(requestTo("https://example.test/models/gemini-studio-test:streamGenerateContent?alt=sse&key=test-key"))
                .andExpect(method(POST))
                .andRespond(withSuccess("""
                        data: {"candidates":[{"content":{"parts":[{"text":"{\\"ok\\":true}"}]},"finishReason":"STOP"}]}

                        """, MediaType.TEXT_EVENT_STREAM));

        GeminiLlmProvider provider = new GeminiLlmProvider(
                new GeminiClientSupport(restClient, "test-key", ""),
                "test-key",
                "gemini-chat-model",
                "gemini-studio-test",
                new ObjectMapper());

        String json = provider.generateJson("retry prompt");
        server.verify();
        assertEquals("{\"ok\":true}", json);
    }
}
