package com.givemepic.backend.media.service;

import com.givemepic.backend.common.ai.GeminiClientSupport;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.http.HttpMethod.POST;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class GeminiVisionOcrEngineTests {

    @Test
    void extractTextForwardsProxySecretHeaderAndInlineDataPayload() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://frontend.example.test/ai-proxy/v1beta");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        RestClient restClient = builder.build();

        server.expect(requestTo("https://frontend.example.test/ai-proxy/v1beta/models/gemini-3.1-flash-lite:generateContent?key=proxy-key"))
                .andExpect(method(POST))
                .andExpect(header(GeminiClientSupport.PROXY_SECRET_HEADER, "secret-123"))
                .andExpect(content().string(containsString("\"inlineData\"")))
                .andExpect(content().string(containsString("\"role\":\"user\"")))
                .andRespond(withSuccess(
                        "{\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"# Lecture Notes\"}]}}]}",
                        MediaType.APPLICATION_JSON));

        GeminiVisionOcrEngine engine = new GeminiVisionOcrEngine(
                new GeminiClientSupport(restClient, "proxy-key", "secret-123"),
                "proxy-key",
                "gemini-3.1-flash-lite");

        String text = engine.extractText(new byte[]{1, 2, 3}, "image/jpeg", "slide.jpg");

        server.verify();
        assertEquals("# Lecture Notes", text);
    }
}
