package com.eilac.gateway.saglik;

import java.time.OffsetDateTime;
import java.util.Map;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class HealthController {

    @Value("${spring.application.name:eilac-gateway}")
    private String uygulamaAdi;

    @GetMapping("/api/health")
    public Map<String, Object> health() {
        return Map.of(
                "durum", "UP",
                "servis", "api-gateway",
                "uygulama", uygulamaAdi,
                "zaman", OffsetDateTime.now().toString());
    }
}
