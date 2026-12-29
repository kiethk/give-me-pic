package com.givemepic.backend.common.observability;

import com.givemepic.backend.common.exception.GlobalExceptionHandler;
import com.givemepic.backend.media.storage.ObjectStorageService;
import io.sentry.SentryEvent;
import io.sentry.protocol.Message;
import io.sentry.protocol.Request;
import io.sentry.protocol.User;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.matchesPattern;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class ObservabilityIntegrationTests {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private ObjectStorageService objectStorageService;

    @Test
    void healthProbesArePublicAndHideDetails() throws Exception {
        for (String path : new String[]{"/actuator/health", "/actuator/health/liveness", "/actuator/health/readiness"}) {
            mockMvc.perform(get(path))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.status").value("UP"))
                    .andExpect(content().string(not(containsString("details"))))
                    .andExpect(content().string(not(containsString("postgresql"))));
        }
    }

    @Test
    void sensitiveActuatorEndpointsAreNotExposed() throws Exception {
        for (String path : new String[]{"/actuator/env", "/actuator/beans"}) {
            int status = mockMvc.perform(get(path)).andReturn().getResponse().getStatus();
            assertTrue(status == 401 || status == 404, "Expected 401 or 404 for " + path + " but got " + status);
        }
    }

    @Test
    void requestIdFilterGeneratesEchoesAndSanitizesHeader() throws Exception {
        mockMvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Request-Id", matchesPattern("^[A-Za-z0-9_-]{8,64}$")));

        mockMvc.perform(get("/api/health").header("X-Request-Id", "test-req_123"))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Request-Id", "test-req_123"));

        mockMvc.perform(get("/api/health").header("X-Request-Id", "bad value with spaces!"))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Request-Id", not("bad value with spaces!")));
    }

    @Test
    void unknownRouteAndWrongMethodStay4xx() throws Exception {
        mockMvc.perform(get("/api/auth/nonexistent-route-check"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/health"))
                .andExpect(status().isMethodNotAllowed());
    }

    @Test
    void globalExceptionHandlerSanitizesUnexpectedErrorsAndHandlesNullMdc() throws Exception {
        GlobalExceptionHandler handler = new GlobalExceptionHandler();
        MDC.remove(RequestIdFilter.MDC_KEY);
        var respNoMdc = handler.handleUnexpectedException(
                new RuntimeException("secret SQL password=abc"),
                new MockHttpServletResponse()
        );
        assertEquals(HttpStatus.INTERNAL_SERVER_ERROR, respNoMdc.getStatusCode());
        assertEquals("Internal server error", respNoMdc.getBody().get("message"));
        assertFalse(respNoMdc.getBody().containsKey("requestId"));

        MDC.put(RequestIdFilter.MDC_KEY, "req-42");
        try {
            var respWithMdc = handler.handleUnexpectedException(
                    new RuntimeException("secret SQL details"),
                    new MockHttpServletResponse()
            );
            assertEquals("req-42", respWithMdc.getBody().get("requestId"));
            assertFalse(respWithMdc.getBody().toString().contains("secret SQL"));
        } finally {
            MDC.remove(RequestIdFilter.MDC_KEY);
        }
    }

    @Test
    void sentryScrubberStripsQueryCookiesHeadersUserAndSecrets() {
        SentryEvent event = new SentryEvent();
        Request req = new Request();
        req.setUrl("https://api.example.com/api/chat/similarity-search?query=private+notes");
        req.setQueryString("query=private+notes");
        req.setCookies("access_token=jwt");
        req.setData("body");
        event.setRequest(req);

        User user = new User();
        user.setEmail("student@example.com");
        event.setUser(user);

        Message msg = new Message();
        msg.setMessage("Failed calling https://host/reset?token=live-secret-token");
        event.setMessage(msg);

        SentryEvent scrubbed = SentryScrubbingConfig.scrubEvent(event);
        assertEquals("https://api.example.com/api/chat/similarity-search", scrubbed.getRequest().getUrl());
        assertNull(scrubbed.getRequest().getQueryString());
        assertNull(scrubbed.getRequest().getCookies());
        assertNull(scrubbed.getRequest().getHeaders());
        assertNull(scrubbed.getRequest().getData());
        assertNull(scrubbed.getUser());
        assertFalse(scrubbed.getMessage().getMessage().contains("live-secret-token"));
        assertTrue(scrubbed.getMessage().getMessage().contains("[REDACTED]"));
    }
}
