package com.givemepic.backend.media.service;

import com.givemepic.backend.common.ai.GeminiClientSupport;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.http.HttpMethod.POST;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class GeminiEmbeddingProviderTests {

    @Test
    void embedParsesGeminiVectorAndSendsConfirmedDimension() {
        RestClient.Builder restClientBuilder = RestClient.builder().baseUrl("https://example.test");
        MockRestServiceServer server = MockRestServiceServer.bindTo(restClientBuilder).build();
        RestClient restClient = restClientBuilder.build();
        String values = IntStream.range(0, 768)
            .mapToObj(index -> "0.1")
            .collect(Collectors.joining(","));
        server.expect(requestTo("https://example.test/models/gemini-embedding-001:embedContent?key=test-key"))
                .andExpect(method(POST))
                .andExpect(content().json("{\"content\":{\"parts\":[{\"text\":\"hello\"}]},\"outputDimensionality\":768}"))
            .andRespond(withSuccess("{\"embedding\":{\"values\":[" + values + "]}}", APPLICATION_JSON));

        GeminiEmbeddingProvider provider = new GeminiEmbeddingProvider(restClient, "test-key", "gemini-embedding-001", 768);

        assertEquals(768, provider.embed("hello").size());
        server.verify();
    }

    @Test
    void embedAttachesProxySecretHeaderWhenUsingProxyBaseUrl() {
        RestClient.Builder restClientBuilder = RestClient.builder().baseUrl("https://frontend.example.test/ai-proxy/v1beta");
        MockRestServiceServer server = MockRestServiceServer.bindTo(restClientBuilder).build();
        RestClient restClient = restClientBuilder.build();

        String values = IntStream.range(0, 768)
                .mapToObj(index -> "0.2")
                .collect(Collectors.joining(","));

        server.expect(requestTo("https://frontend.example.test/ai-proxy/v1beta/models/gemini-embedding-001:embedContent?key=proxy-key"))
                .andExpect(method(POST))
                .andExpect(header(GeminiClientSupport.PROXY_SECRET_HEADER, "secret-123"))
                .andExpect(content().json("{\"content\":{\"parts\":[{\"text\":\"hello\"}]},\"outputDimensionality\":768}"))
                .andRespond(withSuccess("{\"embedding\":{\"values\":[" + values + "]}}", APPLICATION_JSON));

        GeminiEmbeddingProvider provider = new GeminiEmbeddingProvider(
                new GeminiClientSupport(restClient, "proxy-key", "secret-123"),
                "proxy-key",
                "gemini-embedding-001",
                768);

        assertEquals(768, provider.embed("hello").size());
        server.verify();
    }

    @Test
    void embedRetriesOn429HonoringRetryAfterHeader() {
        RestClient.Builder restClientBuilder = RestClient.builder().baseUrl("https://example.test");
        MockRestServiceServer server = MockRestServiceServer.bindTo(restClientBuilder).build();
        RestClient restClient = restClientBuilder.build();

        String values = IntStream.range(0, 768)
                .mapToObj(index -> "0.3")
                .collect(Collectors.joining(","));

        HttpHeaders retryHeaders = new HttpHeaders();
        retryHeaders.set("Retry-After", "0");

        server.expect(requestTo("https://example.test/models/gemini-embedding-001:embedContent?key=test-key"))
                .andExpect(method(POST))
                .andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS).headers(retryHeaders));

        server.expect(requestTo("https://example.test/models/gemini-embedding-001:embedContent?key=test-key"))
                .andExpect(method(POST))
                .andRespond(withSuccess("{\"embedding\":{\"values\":[" + values + "]}}", APPLICATION_JSON));

        GeminiEmbeddingProvider provider = new GeminiEmbeddingProvider(restClient, "test-key", "gemini-embedding-001", 768);

        assertEquals(768, provider.embed("hello").size());
        server.verify();
    }

    @Test
    void l2NormalizeReturnsUnitVectorAndRejectsInvalidValues() {
        List<Float> unit = GeminiEmbeddingProvider.l2Normalize(List.of(3.0f, 4.0f));
        assertEquals(0.6f, unit.get(0), 1e-5f);
        assertEquals(0.8f, unit.get(1), 1e-5f);

        assertThrows(IllegalStateException.class, () -> GeminiEmbeddingProvider.l2Normalize(List.of(0.0f, 0.0f)));
        assertThrows(IllegalStateException.class, () -> GeminiEmbeddingProvider.l2Normalize(List.of(Float.NaN, 1.0f)));
    }

    @Test
    void embedBatchCallsBatchEmbedContentsWithQualifiedModelAndNormalizes() {
        RestClient.Builder restClientBuilder = RestClient.builder().baseUrl("https://example.test");
        MockRestServiceServer server = MockRestServiceServer.bindTo(restClientBuilder).build();
        RestClient restClient = restClientBuilder.build();

        String vec = IntStream.range(0, 768)
                .mapToObj(i -> "1.0")
                .collect(Collectors.joining(","));

        server.expect(requestTo("https://example.test/models/gemini-embedding-001:batchEmbedContents?key=test-key"))
                .andExpect(method(POST))
                .andExpect(content().json("""
                        {
                          "requests": [
                            {"model":"models/gemini-embedding-001","content":{"parts":[{"text":"a"}]},"outputDimensionality":768},
                            {"model":"models/gemini-embedding-001","content":{"parts":[{"text":"b"}]},"outputDimensionality":768}
                          ]
                        }
                        """))
                .andRespond(withSuccess(
                        "{\"embeddings\":[{\"values\":[" + vec + "]},{\"values\":[" + vec + "]}]}",
                        APPLICATION_JSON));

        GeminiEmbeddingProvider provider = new GeminiEmbeddingProvider(restClient, "test-key", "gemini-embedding-001", 768);
        List<List<Float>> out = provider.embedBatch(List.of("a", "b"));

        assertEquals(2, out.size());
        assertEquals(768, out.get(0).size());
        double normSq = out.get(0).stream().mapToDouble(v -> v * v).sum();
        assertTrue(Math.abs(Math.sqrt(normSq) - 1.0) < 1e-4);
        server.verify();
    }
}
