package com.eilac.gateway.filtre;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.InetSocketAddress;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.http.server.reactive.MockServerHttpRequest;
import org.springframework.mock.web.server.MockServerWebExchange;

import com.eilac.gateway.config.EilacOzellikleri;

import reactor.core.publisher.Mono;

class HizSinirlayiciFiltreTesti {

    private final HizSinirlayiciFiltre filtre = new HizSinirlayiciFiltre(new EilacOzellikleri(
            null, null, new EilacOzellikleri.RateLimit(true, 3), null, Map.of()));

    private HttpStatus istek(String ip) {
        MockServerWebExchange ex = MockServerWebExchange.from(
                MockServerHttpRequest.get("/api/doz/saglik").remoteAddress(new InetSocketAddress(ip, 1234)));
        filtre.filter(ex, e -> Mono.empty()).block();
        return ex.getResponse().getStatusCode() == null ? HttpStatus.OK : HttpStatus.valueOf(ex.getResponse().getStatusCode().value());
    }

    @Test
    void limitAsilincaIstemciBazinda429Doner() {
        assertThat(List.of(istek("10.0.0.1"), istek("10.0.0.1"), istek("10.0.0.1")))
                .containsOnly(HttpStatus.OK);
        assertThat(istek("10.0.0.1")).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
        assertThat(istek("10.0.0.2")).isEqualTo(HttpStatus.OK);
    }
}
