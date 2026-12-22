package com.eilac.gateway.guvenlik;

import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import org.springframework.web.server.WebFilter;
import org.springframework.web.server.WebFilterChain;

import reactor.core.publisher.Mono;

/**
 * Yönlendirilen servisler de X-Correlation-Id yazar. Gateway'in yazdığı değerle birlikte
 * yanıtta başlık iki kez görünmesin diye yanıt gönderilmeden önce tek değere indirilir.
 * Korunan değer, isteğe atanan gateway değeridir.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 1)
public class KorelasyonYanitFiltresi implements WebFilter {

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, WebFilterChain chain) {
        String gatewayDegeri = exchange.getResponse().getHeaders().getFirst(KorelasyonFiltresi.BASLIK);
        exchange.getResponse().beforeCommit(() -> {
            HttpHeaders basliklar = exchange.getResponse().getHeaders();
            if (basliklar.getOrEmpty(KorelasyonFiltresi.BASLIK).size() > 1) {
                String deger = gatewayDegeri != null ? gatewayDegeri : basliklar.getFirst(KorelasyonFiltresi.BASLIK);
                basliklar.set(KorelasyonFiltresi.BASLIK, deger);
            }
            return Mono.empty();
        });
        return chain.filter(exchange);
    }
}
