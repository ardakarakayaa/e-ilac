package com.eilac.gateway.auth;

import java.security.SecureRandom;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.Map;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import com.eilac.gateway.guvenlik.JwtUretici;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    public record GirisIstegi(@NotBlank @Email String eposta, @NotBlank String sifre) {
    }

    public record GirisCevabi(String token, String tip, long sureSaniye, long kullaniciId, String rol, String ad) {
    }

    public record KayitIstegi(
            @NotBlank @Size(max = 60) String ad,
            @NotBlank @Size(max = 60) String soyad,
            @NotBlank @Email String eposta,
            @NotBlank @Size(min = 8, max = 72) String sifre,
            String telefon,
            @NotBlank String dogumTarihi,
            String cinsiyet) {
    }

    public record SifreUnuttumIstegi(@NotBlank @Email String eposta) {
    }

    public record SifreSifirlaIstegi(
            @NotBlank @Email String eposta,
            @NotBlank @Pattern(regexp = "\\d{6}") String kod,
            @NotBlank @Size(min = 8, max = 72) String yeniSifre) {
    }

    public record YetkiliKayitIstegi(
            @NotBlank @Size(max = 60) String ad,
            @NotBlank @Size(max = 60) String soyad,
            @NotBlank @Email String eposta,
            @NotBlank @Size(min = 8, max = 72) String sifre,
            String telefon,
            @NotBlank @Pattern(regexp = "DOKTOR|ECZACI|ADMIN") String rol,
            @Size(max = 80) String brans,
            @Size(max = 120) String kurum,
            @Size(max = 20) String diplomaNo,
            @Size(max = 40) String eczaneKodu) {
    }

    public record YetkiliKayitCevabi(long kullaniciId, String rol, String ad, String eposta, String eczaneKodu) {
    }

    private static final SecureRandom RASTGELE = new SecureRandom();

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
        return Mono.fromCallable(() -> depo.epostaIleBul(istek.eposta().trim().toLowerCase())
                        .filter(k -> sifreKodlayici.matches(istek.sifre(), k.sifreHash()))
                        .map(this::oturumAc)
                        .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "E-posta veya şifre hatalı.")))
                .subscribeOn(Schedulers.boundedElastic());
    }

    @PostMapping("/kayit")
    public Mono<GirisCevabi> kayit(@Valid @RequestBody KayitIstegi istek) {
        return Mono.fromCallable(() -> {
                    LocalDate dogum = dogumTarihi(istek.dogumTarihi());
                    String cinsiyet = cinsiyet(istek.cinsiyet());
                    String telefon = telefon(istek.telefon());
                    try {
                        KullaniciDeposu.KullaniciKaydi kayit = depo.hastaKaydet(
                                istek.ad().trim(), istek.soyad().trim(), istek.eposta().trim().toLowerCase(),
                                telefon, sifreKodlayici.encode(istek.sifre()), dogum, cinsiyet);
                        return oturumAc(kayit);
                    } catch (DuplicateKeyException e) {
                        throw new ResponseStatusException(HttpStatus.CONFLICT, "Bu e-posta ile kayıtlı bir hesap var.");
                    }
                })
                .subscribeOn(Schedulers.boundedElastic());
    }

    @PostMapping("/kullanicilar")
    @ResponseStatus(HttpStatus.CREATED)
    public Mono<YetkiliKayitCevabi> yetkiliKaydet(@Valid @RequestBody YetkiliKayitIstegi istek) {
        return Mono.fromCallable(() -> {
                    String rol = istek.rol().trim().toUpperCase();
                    String brans = metin(istek.brans());
                    String kurum = metin(istek.kurum());
                    String diplomaNo = metin(istek.diplomaNo());
                    String eczaneKodu = metin(istek.eczaneKodu());
                    if ("DOKTOR".equals(rol) && (brans == null || diplomaNo == null)) {
                        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Doktor için branş ve diploma no zorunludur.");
                    }
                    if ("ECZACI".equals(rol) && eczaneKodu == null) {
                        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Eczacı için eczane kodu zorunludur.");
                    }
                    String telefon = telefon(istek.telefon());
                    try {
                        KullaniciDeposu.YetkiliKayit kayit = depo.yetkiliKaydet(
                                istek.ad().trim(), istek.soyad().trim(), istek.eposta().trim().toLowerCase(),
                                telefon, sifreKodlayici.encode(istek.sifre()), rol, brans, kurum, diplomaNo, eczaneKodu);
                        return new YetkiliKayitCevabi(kayit.kullaniciId(), kayit.rol(), kayit.ad(), kayit.eposta(), kayit.eczaneKodu());
                    } catch (KullaniciDeposu.EczaneYokException e) {
                        throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Eczane bulunamadı.");
                    } catch (KullaniciDeposu.DiplomaKayitliException e) {
                        throw new ResponseStatusException(HttpStatus.CONFLICT, "Bu diploma no ile kayıtlı bir doktor var.");
                    } catch (DuplicateKeyException e) {
                        throw new ResponseStatusException(HttpStatus.CONFLICT, "Bu e-posta ile kayıtlı bir hesap var.");
                    }
                })
                .subscribeOn(Schedulers.boundedElastic());
    }

    @PostMapping("/sifre-unuttum")
    public Mono<Map<String, String>> sifreUnuttum(@Valid @RequestBody SifreUnuttumIstegi istek) {
        return Mono.fromCallable(() -> {
                    Map<String, String> cevap = new LinkedHashMap<>();
                    cevap.put("mesaj", "Hesap kayıtlıysa sıfırlama kodu oluşturuldu. Kod 15 dakika geçerlidir.");
                    depo.epostaIleBul(istek.eposta().trim().toLowerCase()).ifPresent(k -> {
                        String kod = String.format("%06d", RASTGELE.nextInt(1_000_000));
                        depo.sifirlamaKaydet(k.kullaniciId(), sifreKodlayici.encode(kod), LocalDateTime.now().plusMinutes(15));
                        // Yerel kurulumda e-posta gönderimi yok; kod istemciye verilir.
                        cevap.put("kod", kod);
                    });
                    return cevap;
                })
                .subscribeOn(Schedulers.boundedElastic());
    }

    @PostMapping("/sifre-sifirla")
    public Mono<Map<String, String>> sifreSifirla(@Valid @RequestBody SifreSifirlaIstegi istek) {
        return Mono.fromCallable(() -> {
                    KullaniciDeposu.KullaniciKaydi kullanici = depo.epostaIleBul(istek.eposta().trim().toLowerCase())
                            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Kod geçersiz veya süresi dolmuş."));
                    KullaniciDeposu.SifirlamaKaydi kayit = depo.aktifSifirlama(kullanici.kullaniciId())
                            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Kod geçersiz veya süresi dolmuş."));
                    if (kayit.sonKullanma().isBefore(LocalDateTime.now()) || kayit.deneme() >= 5) {
                        throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Kod geçersiz veya süresi dolmuş.");
                    }
                    if (!sifreKodlayici.matches(istek.kod(), kayit.kodHash())) {
                        depo.sifirlamaDenemeArtir(kayit.sifreSifirlamaId());
                        throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Kod geçersiz veya süresi dolmuş.");
                    }
                    depo.sifreGuncelle(kullanici.kullaniciId(), kayit.sifreSifirlamaId(), sifreKodlayici.encode(istek.yeniSifre()));
                    return Map.of("mesaj", "Şifren güncellendi. Yeni şifrenle giriş yapabilirsin.");
                })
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

    private GirisCevabi oturumAc(KullaniciDeposu.KullaniciKaydi k) {
        depo.sonGirisiGuncelle(k.kullaniciId());
        return new GirisCevabi(jwtUretici.uret(k.kullaniciId(), k.rol(), k.adSoyad()), "Bearer",
                jwtUretici.sureSaniye(), k.kullaniciId(), k.rol(), k.adSoyad());
    }

    private static LocalDate dogumTarihi(String ham) {
        try {
            LocalDate tarih = LocalDate.parse(ham);
            if (tarih.isBefore(LocalDate.of(1900, 1, 1)) || tarih.isAfter(LocalDate.now())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Doğum tarihi geçersiz.");
            }
            return tarih;
        } catch (ResponseStatusException e) {
            throw e;
        } catch (Exception e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Doğum tarihi YYYY-AA-GG olmalıdır.");
        }
    }

    private static String cinsiyet(String ham) {
        if (ham == null || ham.isBlank()) return "B";
        String c = ham.trim().toUpperCase();
        if (!c.equals("K") && !c.equals("E") && !c.equals("B")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cinsiyet K, E veya B olmalıdır.");
        }
        return c;
    }

    private static String metin(String ham) {
        if (ham == null) return null;
        String t = ham.trim();
        return t.isEmpty() ? null : t;
    }

    private static String telefon(String ham) {
        if (ham == null || ham.isBlank()) return null;
        String t = ham.trim();
        if (!t.matches("[0-9+ ]{10,20}")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Telefon numarası geçersiz.");
        }
        return t;
    }
}
