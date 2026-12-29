package com.givemepic.backend.media.service;

import com.givemepic.backend.common.observability.RequestIdFilter;
import com.givemepic.backend.media.entity.Media;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class IngestionServiceClientTests {

    @Test
    void ingestSubmitsJobAndPollsUntilCompletedWithSecretHeader() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://ingestion.internal");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        RestClient restClient = builder.build();

        server.expect(requestTo("https://ingestion.internal/v1/jobs"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(IngestionServiceClient.INGESTION_SECRET_HEADER, "secret-xyz"))
                .andRespond(withStatus(HttpStatus.ACCEPTED)
                        .contentType(MediaType.APPLICATION_JSON)
                        .body("{\"jobId\":\"job-42\"}"));

        server.expect(requestTo("https://ingestion.internal/v1/jobs/job-42"))
                .andExpect(method(HttpMethod.GET))
                .andExpect(header(IngestionServiceClient.INGESTION_SECRET_HEADER, "secret-xyz"))
                .andRespond(withSuccess("{\"jobId\":\"job-42\",\"status\":\"running\",\"processedPages\":1,\"totalPages\":2}", MediaType.APPLICATION_JSON));

        server.expect(requestTo("https://ingestion.internal/v1/jobs/job-42"))
                .andExpect(method(HttpMethod.GET))
                .andExpect(header(IngestionServiceClient.INGESTION_SECRET_HEADER, "secret-xyz"))
                .andRespond(withSuccess("""
                        {
                          "jobId": "job-42",
                          "status": "completed",
                          "processedPages": 2,
                          "totalPages": 2,
                          "result": {
                            "engine": "hybrid-yolo-v1",
                            "totalPageCount": 2,
                            "processedPageCount": 2,
                            "truncated": false,
                            "partialWarning": null,
                            "averageConfidence": 0.95,
                            "fullMarkdown": "# Lecture",
                            "blocks": [
                              {
                                "pageNumber": 1,
                                "blockIndex": 0,
                                "blockType": "title",
                                "bbox": [0.1, 0.1, 0.9, 0.2],
                                "contentMarkdown": "# Lecture",
                                "ocrEngine": "paddleocr",
                                "confidence": 0.95,
                                "croppedStoragePath": null
                              }
                            ]
                          }
                        }
                        """, MediaType.APPLICATION_JSON));

        IngestionServiceClient client = new IngestionServiceClient(
                restClient, "https://ingestion.internal", "secret-xyz", 1L, 5_000L);
        Media media = Media.builder()
                .id(UUID.randomUUID())
                .userId(UUID.randomUUID())
                .sourceType("pdf")
                .fileName("lecture.pdf")
                .storedName("lecture.pdf")
                .sizeBytes(100L)
                .storagePath("users/u/lecture.pdf")
                .url("users/u/lecture.pdf")
                .build();

        IngestionServiceClient.IngestionOutcome outcome = client.ingest(media, "https://s3.example/doc.pdf", 30, 15_000);

        assertEquals("hybrid-yolo-v1", outcome.engine());
        assertEquals(2, outcome.totalPageCount());
        assertEquals(1, outcome.blocks().size());
        assertTrue(client.isConfigured());
        server.verify();
    }

    @Test
    void autowiredConstructorUsesHttp11WithoutH2cUpgradeHeaders() throws IOException {
        List<String> observedUpgrades = new CopyOnWriteArrayList<>();
        HttpServer httpServer = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        httpServer.createContext("/v1/jobs", exchange -> {
            observedUpgrades.add(exchange.getRequestHeaders().getFirst("Upgrade"));
            String path = exchange.getRequestURI().getPath();
            byte[] responseBytes;
            int statusCode;
            if ("POST".equalsIgnoreCase(exchange.getRequestMethod()) && "/v1/jobs".equals(path)) {
                statusCode = 202;
                responseBytes = "{\"jobId\":\"job-http11\"}".getBytes(StandardCharsets.UTF_8);
            } else if ("GET".equalsIgnoreCase(exchange.getRequestMethod()) && "/v1/jobs/job-http11".equals(path)) {
                statusCode = 200;
                responseBytes = """
                        {
                          "jobId": "job-http11",
                          "status": "completed",
                          "processedPages": 1,
                          "totalPages": 1,
                          "result": {
                            "engine": "hybrid-yolo-v1",
                            "totalPageCount": 1,
                            "processedPageCount": 1,
                            "truncated": false,
                            "partialWarning": null,
                            "averageConfidence": 0.99,
                            "fullMarkdown": "# Clean HTTP/1.1",
                            "blocks": []
                          }
                        }
                        """.getBytes(StandardCharsets.UTF_8);
            } else {
                statusCode = 404;
                responseBytes = "{}".getBytes(StandardCharsets.UTF_8);
            }
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(statusCode, responseBytes.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(responseBytes);
            }
        });
        httpServer.start();

        try {
            String baseUrl = "http://127.0.0.1:" + httpServer.getAddress().getPort();
            IngestionServiceClient client = new IngestionServiceClient(
                    RestClient.builder(), baseUrl, "local-secret", 10L, 5L);

            Media media = Media.builder()
                    .id(UUID.randomUUID())
                    .userId(UUID.randomUUID())
                    .sourceType("pdf")
                    .fileName("pedigree.pdf")
                    .storedName("pedigree.pdf")
                    .sizeBytes(512L)
                    .storagePath("users/u/pedigree.pdf")
                    .url("users/u/pedigree.pdf")
                    .build();

            IngestionServiceClient.IngestionOutcome outcome = client.ingest(
                    media, "https://s3.example/pedigree.pdf", 30, 15_000);

            assertEquals("hybrid-yolo-v1", outcome.engine());
            assertEquals("# Clean HTTP/1.1", outcome.fullMarkdown());
            assertEquals(2, observedUpgrades.size());
            for (String upgradeHeader : observedUpgrades) {
                assertNull(upgradeHeader, "HTTP/1.1 client must not send h2c Upgrade header");
            }
        } finally {
            httpServer.stop(0);
        }
    }

    @Test
    void ingestPropagatesRequestIdFromMdc() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://ingestion.internal");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        RestClient restClient = builder.build();

        server.expect(requestTo("https://ingestion.internal/v1/jobs"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(RequestIdFilter.REQUEST_ID_HEADER, "req-trace-99"))
                .andRespond(withStatus(HttpStatus.ACCEPTED)
                        .contentType(MediaType.APPLICATION_JSON)
                        .body("{\"jobId\":\"job-trace\"}"));

        server.expect(requestTo("https://ingestion.internal/v1/jobs/job-trace"))
                .andExpect(method(HttpMethod.GET))
                .andExpect(header(RequestIdFilter.REQUEST_ID_HEADER, "req-trace-99"))
                .andRespond(withSuccess("""
                        {
                          "jobId": "job-trace",
                          "status": "completed",
                          "processedPages": 1,
                          "totalPages": 1,
                          "result": {
                            "engine": "hybrid-yolo-v1",
                            "totalPageCount": 1,
                            "processedPageCount": 1,
                            "truncated": false,
                            "partialWarning": null,
                            "averageConfidence": 0.9,
                            "fullMarkdown": "ok",
                            "blocks": []
                          }
                        }
                        """, MediaType.APPLICATION_JSON));

        IngestionServiceClient client = new IngestionServiceClient(
                restClient, "https://ingestion.internal", "secret-xyz", 1L, 5_000L);
        Media media = Media.builder()
                .id(UUID.randomUUID())
                .userId(UUID.randomUUID())
                .sourceType("image")
                .fileName("board.jpg")
                .storedName("board.jpg")
                .sizeBytes(100L)
                .storagePath("users/u/board.jpg")
                .url("users/u/board.jpg")
                .build();

        MDC.put(RequestIdFilter.MDC_KEY, "req-trace-99");
        try {
            IngestionServiceClient.IngestionOutcome outcome = client.ingest(media, "https://s3.example/board.jpg", 10, 5_000);
            assertEquals("ok", outcome.fullMarkdown());
            server.verify();
        } finally {
            MDC.remove(RequestIdFilter.MDC_KEY);
        }
    }
}
