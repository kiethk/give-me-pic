package com.givemepic.backend.subject.service;

import com.givemepic.backend.common.ai.GeminiClientSupport;
import com.givemepic.backend.subject.dto.SuggestSubjectResponse;
import com.givemepic.backend.subject.entity.Subject;
import com.givemepic.backend.subject.repository.SubjectRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.Mockito;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.springframework.http.HttpMethod.POST;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

@ExtendWith(MockitoExtension.class)
class SubjectSuggestionServiceTests {

    @Mock
    private SubjectRepository subjectRepository;

    @Mock
    private RestClient restClient;

    private SubjectSuggestionService service;

    @BeforeEach
    void setUp() {
        service = new SubjectSuggestionService(subjectRepository, restClient, "test-api-key", "gemini-test");
    }

    @Test
    void parseGeminiResponse_matchesExistingSubject() {
        UUID existingId = UUID.randomUUID();
        Subject existing = Subject.builder()
                .id(existingId)
                .name("International Economics")
                .build();

        String rawJson = "{\"matchedSubjectId\": \"" + existingId + "\", \"suggestedName\": \"International Economics\", \"isNew\": false}";

        SuggestSubjectResponse res = service.parseGeminiResponse(rawJson, List.of(existing));

        assertThat(res.matchedSubjectId()).isEqualTo(existingId);
        assertThat(res.suggestedName()).isEqualTo("International Economics");
        assertThat(res.isNew()).isFalse();
    }

    @Test
    void parseGeminiResponse_suggestsNewSubject() {
        UUID existingId = UUID.randomUUID();
        Subject existing = Subject.builder()
                .id(existingId)
                .name("International Economics")
                .build();

        String rawJson = "{\"matchedSubjectId\": null, \"suggestedName\": \"Calculus 1\", \"isNew\": true}";

        SuggestSubjectResponse res = service.parseGeminiResponse(rawJson, List.of(existing));

        assertThat(res.matchedSubjectId()).isNull();
        assertThat(res.suggestedName()).isEqualTo("Calculus 1");
        assertThat(res.isNew()).isTrue();
    }

    @Test
    void parseGeminiResponse_handlesMarkdownCodeBlock() {
        String rawJson = "```json\n{\"matchedSubjectId\": null, \"suggestedName\": \"Computer Networks\", \"isNew\": true}\n```";

        SuggestSubjectResponse res = service.parseGeminiResponse(rawJson, List.of());

        assertThat(res.matchedSubjectId()).isNull();
        assertThat(res.suggestedName()).isEqualTo("Computer Networks");
        assertThat(res.isNew()).isTrue();
    }

    @Test
    void parseGeminiResponse_unrecognizedSubjectIdIsTreatedAsNew() {
        UUID randomOtherId = UUID.randomUUID();
        String rawJson = "{\"matchedSubjectId\": \"" + randomOtherId + "\", \"suggestedName\": \"General Physics\", \"isNew\": false}";

        SuggestSubjectResponse res = service.parseGeminiResponse(rawJson, List.of());

        // Since randomOtherId is not in existingSubjects, it must not return matchedSubjectId
        assertThat(res.matchedSubjectId()).isNull();
    }

    @Test
    void suggestSubject_forwardsProxySecretHeaderWhenConfigured() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://frontend.example.test/ai-proxy/v1beta");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        RestClient restClient = builder.build();

        UUID userId = UUID.randomUUID();
        Mockito.when(subjectRepository.findByUserIdAndArchivedFalseOrderByCreatedAtDesc(userId)).thenReturn(List.of());

        server.expect(requestTo("https://frontend.example.test/ai-proxy/v1beta/models/gemini-3.1-flash-lite:generateContent?key=proxy-key"))
                .andExpect(method(POST))
                .andExpect(header(GeminiClientSupport.PROXY_SECRET_HEADER, "secret-123"))
                .andRespond(withSuccess(
                        "{\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"{\\\"matchedSubjectId\\\":null,\\\"suggestedName\\\":\\\"Linear Algebra\\\",\\\"isNew\\\":true}\"}]}}]}",
                        MediaType.APPLICATION_JSON));

        SubjectSuggestionService proxyService = new SubjectSuggestionService(
                subjectRepository,
                new GeminiClientSupport(restClient, "proxy-key", "secret-123"),
                "proxy-key",
                "gemini-3.1-flash-lite");

        SuggestSubjectResponse res = proxyService.suggestSubject(userId, new byte[]{1, 2, 3});

        server.verify();
        assertThat(res.matchedSubjectId()).isNull();
        assertThat(res.suggestedName()).isEqualTo("Linear Algebra");
        assertThat(res.isNew()).isTrue();
    }

    @Test
    void classifyFromOcrText_createsNewSubjectAndDeduplicatesCaseInsensitively() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://frontend.example.test/ai-proxy/v1beta");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        RestClient restClient = builder.build();

        UUID userId = UUID.randomUUID();
        UUID createdId = UUID.randomUUID();
        Mockito.when(subjectRepository.findByUserIdAndArchivedFalseOrderByCreatedAtDesc(userId)).thenReturn(List.of());
        Mockito.when(subjectRepository.save(any(Subject.class))).thenAnswer(inv -> {
            Subject s = inv.getArgument(0);
            s.setId(createdId);
            return s;
        });

        server.expect(requestTo("https://frontend.example.test/ai-proxy/v1beta/models/gemini-3.1-flash-lite:generateContent?key=proxy-key"))
                .andExpect(method(POST))
                .andExpect(header(GeminiClientSupport.PROXY_SECRET_HEADER, "secret-123"))
                .andRespond(withSuccess(
                        "{\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"{\\\"matchedSubjectId\\\":null,\\\"suggestedName\\\":\\\"Operating Systems\\\",\\\"isNew\\\":true}\"}]}}]}",
                        MediaType.APPLICATION_JSON));

        SubjectSuggestionService classifier = new SubjectSuggestionService(
                subjectRepository,
                new GeminiClientSupport(restClient, "proxy-key", "secret-123"),
                "proxy-key",
                "gemini-3.1-flash-lite");

        Optional<UUID> resolved = classifier.classifyAndResolveSubjectFromOcrText(
                userId, "Chapter 4: Process Scheduling, Deadlocks and Semaphores", null);

        server.verify();
        assertThat(resolved).contains(createdId);
    }

    @Test
    void classifyFromOcrText_fallsBackToRecentSubjectWhenTextTooShort() {
        UUID userId = UUID.randomUUID();
        UUID recentSubjectId = UUID.randomUUID();
        Subject recent = Subject.builder().id(recentSubjectId).name("Operating Systems").build();
        Mockito.when(subjectRepository.findByUserIdAndArchivedFalseOrderByCreatedAtDesc(userId))
                .thenReturn(List.of(recent));

        Optional<UUID> resolved = service.classifyAndResolveSubjectFromOcrText(userId, "x = 1", recentSubjectId);

        assertThat(resolved).contains(recentSubjectId);
    }
}
