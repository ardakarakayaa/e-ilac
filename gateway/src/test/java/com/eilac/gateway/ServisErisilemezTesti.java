package com.eilac.gateway;

import java.io.IOException;
import java.net.ServerSocket;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.reactive.server.WebTestClient;

import com.eilac.gateway.auth.KullaniciDeposu;
import com.eilac.gateway.guvenlik.JwtUretici;

/** IlacRadar kapalıyken gateway 500 yerine 503 ve standart hata gövdesi döner. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
class ServisErisilemezTesti {

    @DynamicPropertySource
    static void kapaliServis(DynamicPropertyRegistry registry) throws IOException {
        int kapaliPort;
        try (ServerSocket s = new ServerSocket(0)) {
            kapaliPort = s.getLocalPort();
        }
        registry.add("eilac.servisler.ilacradar.uri", () -> "http://127.0.0.1:" + kapaliPort);
    }

    @Value("${local.server.port}")
    int port;

    @Autowired
    JwtUretici jwtUretici;

    @MockitoBean
    KullaniciDeposu kullaniciDeposu;

    @Test
    void kapaliServis503Doner() {
        WebTestClient.bindToServer().baseUrl("http://localhost:" + port).build()
                .get().uri("/api/ilacradar/stok?barkod=8699525095015&il=Istanbul")
                .header("Authorization", "Bearer " + jwtUretici.uret(4, "HASTA", "Test Kullanıcı"))
                .exchange()
                .expectStatus().isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
                .expectHeader().exists("X-Correlation-Id")
                .expectBody()
                .jsonPath("$.status").isEqualTo(503)
                .jsonPath("$.path").isEqualTo("/api/ilacradar/stok")
                .jsonPath("$.requestId").exists();
    }

    @Test
    void herkeseAcikWsdlDeKapaliysa503Doner() {
        WebTestClient.bindToServer().baseUrl("http://localhost:" + port).build()
                .get().uri("/api/ilacradar/wsdl")
                .exchange()
                .expectStatus().isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
    }
}
