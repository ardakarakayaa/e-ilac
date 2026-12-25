package com.eilac.gateway.log;

import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpMethod;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import org.springframework.web.server.WebFilter;
import org.springframework.web.server.WebFilterChain;

import com.eilac.gateway.config.EilacOzellikleri;
import com.eilac.gateway.guvenlik.KorelasyonFiltresi;

import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

/**
 * /api isteklerini mevcut X-Correlation-Id ile dbo.ServisCagriLog tablosuna yazar.
 * Korelasyon ve hız sınırından sonra, güvenlik zincirini saracak kadar erken çalışır;
 * 401 ve 429 yanıtları da kayda geçer. JDBC olay döngüsünü bloklamasın diye yazma
 * boundedElastic üzerindedir.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 2)
public class ServisCagriLogFiltresi implements WebFilter {

    private final ServisCagriLogDeposu depo;
    private final boolean aktif;

    public ServisCagriLogFiltresi(ServisCagriLogDeposu depo, EilacOzellikleri ozellikler) {
        this.depo = depo;
        this.aktif = ozellikler.cagriLog() == null || ozellikler.cagriLog().aktif();
    }

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, WebFilterChain chain) {
        String yol = exchange.getRequest().getPath().value();
        if (!aktif || HttpMethod.OPTIONS.equals(exchange.getRequest().getMethod()) || !yol.startsWith("/api")) {
            return chain.filter(exchange);
        }
        long baslangic = System.currentTimeMillis();
        return chain.filter(exchange)
                .materialize()
                .flatMap(sinyal -> kaydet(exchange, baslangic).then(sinyal.isOnError()
                        ? Mono.error(sinyal.getThrowable())
                        : Mono.empty()));
    }

    private Mono<Void> kaydet(ServerWebExchange exchange, long baslangic) {
        String korelasyon = exchange.getRequest().getHeaders().getFirst(KorelasyonFiltresi.BASLIK);
        if (korelasyon == null || korelasyon.isBlank()) {
            korelasyon = exchange.getResponse().getHeaders().getFirst(KorelasyonFiltresi.BASLIK);
        }
        Integer durum = exchange.getResponse().getStatusCode() == null
                ? null
                : exchange.getResponse().getStatusCode().value();
        int sureMs = (int) Math.min(Integer.MAX_VALUE, Math.max(0, System.currentTimeMillis() - baslangic));
        String metot = exchange.getRequest().getMethod() == null ? "GET" : exchange.getRequest().getMethod().name();
        String yol = exchange.getRequest().getPath().value();
        String soap = exchange.getRequest().getHeaders().getFirst("SOAPAction");
        String korelasyonId = korelasyon;
        return exchange.getPrincipal()
                .ofType(JwtAuthenticationToken.class)
                .map(token -> parseKullanici(token.getToken().getSubject()))
                .defaultIfEmpty(0)
                .flatMap(id -> Mono.fromRunnable(() -> depo.yaz(CagriKaydi.olustur(
                                korelasyonId, metot, yol, soap, durum, sureMs, id == 0 ? null : id)))
                        .subscribeOn(Schedulers.boundedElastic())
                        .then())
                .onErrorResume(e -> Mono.empty());
    }

    private static Integer parseKullanici(String sub) {
        if (sub == null || sub.isBlank()) return 0;
        try {
            long id = Long.parseLong(sub);
            return id > 0 && id <= Integer.MAX_VALUE ? (int) id : 0;
        } catch (NumberFormatException e) {
            return 0;
        }
    }
}
