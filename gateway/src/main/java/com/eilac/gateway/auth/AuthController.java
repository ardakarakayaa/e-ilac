package com.eilac.gateway.auth;

import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import com.eilac.gateway.guvenlik.JwtUretici;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    public record GirisIstegi(@NotBlank @Email String eposta, @NotBlank String sifre) {
    }

    public record GirisCevabi(String token, String tip, long sureSaniye, long kullaniciId, String rol, String ad) {
    }

    private final KullaniciDeposu depo;
    private final PasswordEncoder sifreKodlayici;
    private final JwtUretici jwtUretici;

    public AuthController(KullaniciDeposu depo, PasswordEncoder sifreKodlayici, JwtUretici jwtUretici) {
        this.depo = depo;
        this.sifreKodlayici = sifreKodlayici;
        this.jwtUretici = jwtUretici;
    }

    @PostMapping("/giris")
    public Mono<GirisCevabi> giris(@Valid @RequestBody GirisIstegi istek) {
        return Mono.fromCallable(() -> depo.epostaIleBul(istek.eposta())
                        .filter(k -> sifreKodlayici.matches(istek.sifre(), k.sifreHash()))
                        .map(k -> {
                            depo.sonGirisiGuncelle(k.kullaniciId());
                            return new GirisCevabi(jwtUretici.uret(k.kullaniciId(), k.rol(), k.adSoyad()), "Bearer",
                                    jwtUretici.sureSaniye(), k.kullaniciId(), k.rol(), k.adSoyad());
                        })
                        .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "E-posta veya şifre hatalı.")))
                .subscribeOn(Schedulers.boundedElastic());
    }

    @GetMapping("/ben")
    public Map<String, Object> ben(@AuthenticationPrincipal Jwt jwt) {
        return Map.of(
                "kullaniciId", Long.parseLong(jwt.getSubject()),
                "rol", jwt.getClaimAsString(JwtUretici.ROL_CLAIM),
                "ad", String.valueOf(jwt.getClaimAsString("ad")),
                "bitis", String.valueOf(jwt.getExpiresAt()));
    }
}
