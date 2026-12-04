package com.eilac.gateway.config;

import java.util.Map;

import org.springframework.cloud.gateway.route.RouteLocator;
import org.springframework.cloud.gateway.route.builder.RouteLocatorBuilder;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;

import com.eilac.gateway.filtre.KimlikBasligiFiltresi;

/**
 * eilac.servisler altındaki HTTP/SOAP servislerini Spring Cloud Gateway route'larına çevirir.
 * GRPC servisleri proxy edilemez; onlar için REST->gRPC köprüsü controller'lardadır (bkz. doz paketi).
 * kimlik-ilet: false olan (dış/hazır API) servislere JWT ve kimlik başlıkları gönderilmez.
 */
@Configuration
public class RouteYapilandirmasi {

    @Bean
    RouteLocator eilacRoutelari(RouteLocatorBuilder builder, EilacOzellikleri ozellikler) {
        RouteLocatorBuilder.Builder routes = builder.routes();
        for (Map.Entry<String, EilacOzellikleri.Servis> kayit : ozellikler.servisler().entrySet()) {
            EilacOzellikleri.Servis servis = kayit.getValue();
            if (servis.grpcMi() || servis.uri() == null || servis.yol() == null) {
                continue;
            }
            routes.route(kayit.getKey(), r -> r
                    .path(servis.yol())
                    .filters(f -> {
                        f.stripPrefix(servis.onekKirp())
                                .addResponseHeader("X-Servis", kayit.getKey());
                        if (servis.kimlikIlet()) {
                            f.addRequestHeader("X-Gateway", "e-ilac");
                        } else {
                            f.removeRequestHeader(HttpHeaders.AUTHORIZATION)
                                    .removeRequestHeader(HttpHeaders.COOKIE)
                                    .removeRequestHeader(KimlikBasligiFiltresi.KULLANICI_ID)
                                    .removeRequestHeader(KimlikBasligiFiltresi.KULLANICI_ROL);
                        }
                        return f;
                    })
                    .uri(servis.uri()));
        }
        return routes.build();
    }
}
