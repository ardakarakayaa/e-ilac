package com.eilac.gateway.log;

import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.reactive.server.WebTestClient;

import com.eilac.gateway.auth.KullaniciDeposu;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
@TestPropertySource(properties = "eilac.cagri-log.aktif=true")
class ServisCagriLogFiltresiTesti {

    @Value("${local.server.port}")
    int port;

    WebTestClient istemci;

    @MockitoBean
    KullaniciDeposu kullaniciDeposu;

    @MockitoBean
    ServisCagriLogDeposu depo;

    @BeforeEach
    void kur() {
        istemci = WebTestClient.bindToServer().baseUrl("http://localhost:" + port).build();
    }

    @Test
    void healthIstegiKorelasyonIdIleYazilir() {
        istemci.get().uri("/api/health")
                .header("X-Correlation-Id", "log-kor-1")
                .exchange()
                .expectStatus().isOk()
                .expectHeader().valueEquals("X-Correlation-Id", "log-kor-1");

        verify(depo, timeout(3000)).yaz(argThat(k ->
                "log-kor-1".equals(k.korelasyonId())
                        && "gateway".equals(k.servis())
                        && "REST".equals(k.protokol())
                        && k.islem().contains("/api/health")
                        && Integer.valueOf(200).equals(k.httpDurum())));
    }
}
