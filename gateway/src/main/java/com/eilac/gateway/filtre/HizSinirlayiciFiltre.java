package com.eilac.gateway.filtre;

import java.net.InetSocketAddress;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import org.springframework.web.server.WebFilter;
import org.springframework.web.server.WebFilterChain;

import com.eilac.gateway.config.EilacOzellikleri;

import reactor.core.publisher.Mono;

/**
 * Bellek içi, istemci IP'si başına sabit pencereli (1 dk) hız sınırlayıcı.
 * Sıfır maliyet hedefi için Redis gerektirmez; çok instance'lı kurulumda Redis tabanlı
 * RequestRateLimiter filtresine geçilmelidir.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
public class HizSinirlayiciFiltre implements WebFilter {

    private record Pencere(long dakika, AtomicInteger sayac) {
    }

    private final Map<String, Pencere> pencereler = new ConcurrentHashMap<>();
    private final EilacOzellikleri.RateLimit ayar;

    public HizSinirlayiciFiltre(EilacOzellikleri ozellikler) {
        this.ayar = ozellikler.rateLimit();
    }

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, WebFilterChain chain) {
        if (!ayar.aktif() || exchange.getRequest().getPath().value().startsWith("/actuator")) {
            return chain.filter(exchange);
        }
        long dakika = System.currentTimeMillis() / 60_000;
        String anahtar = istemci(exchange);
        Pencere p = pencereler.compute(anahtar, (k, eski) ->
                eski == null || eski.dakika() != dakika ? new Pencere(dakika, new AtomicInteger()) : eski);
        if (p.sayac().incrementAndGet() > ayar.dakikaBasina()) {
            exchange.getResponse().setStatusCode(HttpStatus.TOO_MANY_REQUESTS);
            exchange.getResponse().getHeaders().set("Retry-After", Long.toString(60 - (System.currentTimeMillis() / 1000) % 60));
            return exchange.getResponse().setComplete();
        }
        if (pencereler.size() > 10_000) {
            pencereler.entrySet().removeIf(e -> e.getValue().dakika() != dakika);
        }
        return chain.filter(exchange);
    }

    private static String istemci(ServerWebExchange exchange) {
        InetSocketAddress adres = exchange.getRequest().getRemoteAddress();
        return adres != null && adres.getAddress() != null ? adres.getAddress().getHostAddress() : "bilinmiyor";
    }
}
