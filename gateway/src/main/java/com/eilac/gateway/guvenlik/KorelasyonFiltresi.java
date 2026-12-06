package com.eilac.gateway.guvenlik;

import java.util.UUID;
import java.util.regex.Pattern;

import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import org.springframework.web.server.WebFilter;
import org.springframework.web.server.WebFilterChain;

import reactor.core.publisher.Mono;

/** Her isteğe X-Correlation-Id verir; servis loglarında (ServisCagriLog.KorelasyonId) uçtan uca izleme için. */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class KorelasyonFiltresi implements WebFilter {

    public static final String BASLIK = "X-Correlation-Id";

    /** Servislerle aynı desen (ör. services/ilac-radar/src/sunucu.js); aksi halde servis kendi kimliğini üretir. */
    private static final Pattern DESEN = Pattern.compile("^[\\w.:-]{1,64}$");

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, WebFilterChain chain) {
        String gelen = exchange.getRequest().getHeaders().getFirst(BASLIK);
        String id = gelen != null && DESEN.matcher(gelen).matches() ? gelen : UUID.randomUUID().toString();
        ServerWebExchange yeni = exchange.mutate()
                .request(r -> r.headers(h -> h.set(BASLIK, id)))
                .build();
        yeni.getResponse().getHeaders().set(BASLIK, id);
        return chain.filter(yeni);
    }
}
