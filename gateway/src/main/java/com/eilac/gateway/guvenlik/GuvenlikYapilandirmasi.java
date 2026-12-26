package com.eilac.gateway.guvenlik;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.reactive.EnableWebFluxSecurity;
import org.springframework.security.config.web.server.ServerHttpSecurity;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusReactiveJwtDecoder;
import org.springframework.security.oauth2.jwt.ReactiveJwtDecoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.oauth2.server.resource.authentication.JwtGrantedAuthoritiesConverter;
import org.springframework.security.oauth2.server.resource.authentication.ReactiveJwtAuthenticationConverterAdapter;
import org.springframework.security.web.server.SecurityWebFilterChain;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.reactive.CorsConfigurationSource;
import org.springframework.web.cors.reactive.UrlBasedCorsConfigurationSource;

import com.eilac.gateway.config.EilacOzellikleri;

@Configuration
@EnableWebFluxSecurity
public class GuvenlikYapilandirmasi {

    @Bean
    SecurityWebFilterChain guvenlikZinciri(ServerHttpSecurity http, EilacOzellikleri ozellikler) {
        List<String> acikYollar = new ArrayList<>(List.of(
                "/api/auth/giris",
                "/api/auth/kayit",
                "/api/auth/sifre-unuttum",
                "/api/auth/sifre-sifirla",
                "/api/health",
                "/actuator/health/**",
                "/actuator/info"));
        ozellikler.servisler().values().forEach(s -> acikYollar.addAll(s.herkeseAcik()));

        return http
                .csrf(ServerHttpSecurity.CsrfSpec::disable)
                .httpBasic(ServerHttpSecurity.HttpBasicSpec::disable)
                .formLogin(ServerHttpSecurity.FormLoginSpec::disable)
                .cors(c -> {})
                .authorizeExchange(a -> a
                        .pathMatchers(HttpMethod.OPTIONS).permitAll()
                        .pathMatchers(acikYollar.toArray(String[]::new)).permitAll()
                        .pathMatchers("/api/auth/kullanicilar", "/api/doz/uyarilar/**", "/api/takip/yonetim/**", "/api/asi/yonetim/**",
                                "/api/ilac-tanima/yonetim/**", "/api/raporlar/kpi/yenile", "/actuator/**").hasRole("ADMIN")
                        // KPI raporu: kimliksiz toplu göstergeler (veri ambarı); ADMIN ve DOKTOR.
                        .pathMatchers("/api/raporlar/**").hasAnyRole("ADMIN", "DOKTOR")
                        // Karşılanmayan talep haritası operasyon verisidir; hasta/yakın/doktor görmez.
                        .pathMatchers(HttpMethod.GET, "/api/ilacradar/talep-haritasi").hasAnyRole("ADMIN", "ECZACI")
                        .anyExchange().authenticated())
                .oauth2ResourceServer(o -> o.jwt(j -> j.jwtAuthenticationConverter(jwtDonusturucu())))
                .build();
    }

    /** "rol" claim'i (ör. HASTA) -> ROLE_HASTA yetkisi. */
    private ReactiveJwtAuthenticationConverterAdapter jwtDonusturucu() {
        JwtGrantedAuthoritiesConverter yetkiler = new JwtGrantedAuthoritiesConverter();
        yetkiler.setAuthoritiesClaimName(JwtUretici.ROL_CLAIM);
        yetkiler.setAuthorityPrefix("ROLE_");
        JwtAuthenticationConverter donusturucu = new JwtAuthenticationConverter();
        donusturucu.setJwtGrantedAuthoritiesConverter(yetkiler);
        return new ReactiveJwtAuthenticationConverterAdapter(donusturucu);
    }

    @Bean
    SecretKey jwtAnahtari(EilacOzellikleri ozellikler) {
        String secret = ozellikler.jwt().secret();
        if (secret == null || secret.getBytes(StandardCharsets.UTF_8).length < 32) {
            throw new IllegalStateException("JWT_SECRET en az 32 byte olmalıdır (HS256).");
        }
        return new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
    }

    @Bean
    ReactiveJwtDecoder jwtDecoder(SecretKey jwtAnahtari, EilacOzellikleri ozellikler) {
        NimbusReactiveJwtDecoder decoder = NimbusReactiveJwtDecoder.withSecretKey(jwtAnahtari).macAlgorithm(MacAlgorithm.HS256).build();
        decoder.setJwtValidator(JwtValidators.createDefaultWithIssuer(ozellikler.jwt().issuer()));
        return decoder;
    }

    @Bean
    PasswordEncoder sifreKodlayici() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    CorsConfigurationSource corsConfigurationSource(EilacOzellikleri ozellikler) {
        CorsConfiguration cors = new CorsConfiguration();
        cors.setAllowedOrigins(ozellikler.cors().izinliOriginler());
        cors.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        cors.setAllowedHeaders(List.of("Authorization", "Content-Type", "SOAPAction", KorelasyonFiltresi.BASLIK));
        cors.setExposedHeaders(List.of(KorelasyonFiltresi.BASLIK, "Retry-After"));
        cors.setMaxAge(3600L);
        UrlBasedCorsConfigurationSource kaynak = new UrlBasedCorsConfigurationSource();
        kaynak.registerCorsConfiguration("/**", cors);
        return kaynak;
    }
}
