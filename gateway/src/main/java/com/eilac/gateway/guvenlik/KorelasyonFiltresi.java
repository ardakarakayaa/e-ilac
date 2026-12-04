package com.eilac.gateway.guvenlik;

import java.util.UUID;

import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.server.ServerWebExchange;
import org.springframework.web.server.WebFilter;
import org.springframework.web.server.WebFilterChain;

import reactor.core.publisher.Mono;

/** Her isteğe X-Correlation-Id verir; servis loglarında (ServisCagriLog.KorelasyonId) uçtan uca izleme için. */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class KorelasyonFiltresi implements WebFilter {

    public static final String BASLIK = "X-Correlation-Id";

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, WebFilterChain chain) {
        String gelen = exchange.getRequest().getHeaders().getFirst(BASLIK);
        String id = StringUtils.hasText(gelen) && gelen.length() <= 64 ? gelen : UUID.randomUUID().toString();
        ServerWebExchange yeni = exchange.mutate()
                .request(r -> r.headers(h -> h.set(BASLIK, id)))
                .build();
        yeni.getResponse().getHeaders().set(BASLIK, id);
        return chain.filter(yeni);
    }
}
