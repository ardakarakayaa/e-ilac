package com.eilac.gateway.filtre;

import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import org.springframework.core.Ordered;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;

import com.eilac.gateway.guvenlik.JwtUretici;

import reactor.core.publisher.Mono;

/**
 * Route edilen isteklere doğrulanmış kimliği başlık olarak ekler. Arka servisler JWT çözmek
 * zorunda kalmadan X-Kullanici-Id / X-Kullanici-Rol okuyabilir. İstemcinin gönderdiği
 * aynı adlı başlıklar sahteciliği önlemek için her zaman silinir.
 */
@Component
public class KimlikBasligiFiltresi implements GlobalFilter, Ordered {

    public static final String KULLANICI_ID = "X-Kullanici-Id";
    public static final String KULLANICI_ROL = "X-Kullanici-Rol";

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
        ServerWebExchange temiz = exchange.mutate()
                .request(r -> r.headers(h -> {
                    h.remove(KULLANICI_ID);
                    h.remove(KULLANICI_ROL);
                }))
                .build();
        return temiz.getPrincipal()
                .filter(JwtAuthenticationToken.class::isInstance)
                .cast(JwtAuthenticationToken.class)
                .map(token -> temiz.mutate()
                        .request(r -> r.headers(h -> {
                            h.set(KULLANICI_ID, token.getToken().getSubject());
                            String rol = token.getToken().getClaimAsString(JwtUretici.ROL_CLAIM);
                            if (rol != null) {
                                h.set(KULLANICI_ROL, rol);
                            }
                        }))
                        .build())
                .defaultIfEmpty(temiz)
                .flatMap(chain::filter);
    }

    @Override
    public int getOrder() {
        return Ordered.HIGHEST_PRECEDENCE;
    }
}
