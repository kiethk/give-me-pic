package com.givemepic.backend.chat.controller;

import com.givemepic.backend.chat.service.DevRagInspectService;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * Dev-only RAG research lab controller (never loaded in prod or unless DEV_RAG_LAB_ENABLED=true).
 */
@RestController
@RequestMapping("/api/dev/rag")
@Profile("dev & !prod & !production")
@ConditionalOnProperty(name = "app.dev-rag-lab.enabled", havingValue = "true")
@RequiredArgsConstructor
public class DevRagInspectController {

    private final DevRagInspectService devRagInspectService;

    @GetMapping("/health")
    public ResponseEntity<Map<String, Object>> health() {
        return ResponseEntity.ok(Map.of(
                "status", "ok",
                "model", devRagInspectService.modelName()
        ));
    }

    @PostMapping("/inspect")
    public ResponseEntity<DevRagInspectService.DevRagInspectResponse> inspect(
            @RequestBody DevRagInspectService.DevRagInspectRequest request) {
        return ResponseEntity.ok(devRagInspectService.inspect(request));
    }
}
