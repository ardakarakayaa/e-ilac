package com.eilac.gateway.istemci;

import java.sql.SQLException;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.format.ResolverStyle;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.Callable;

import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

/**
 * Web ve mobil istemciler için hasta seçimi ve randevu işlemleri.
 * Kimlik JWT'den alınır.
 * Liste, dbo.Randevu kayıtlarını ve reçetenin kontrol tarihini birlikte döner.
 * Randevu alma işlemi MHRS'de yapılır; alınan randevu POST /api/randevular ile kaydedilir.
 * Kontrol tarihi PUT /api/takip/recete/{receteId}/kontrol ile girilir.
 */
@RestController
public class IstemciVeriController {

    static final String MHRS_URL = "https://www.mhrs.gov.tr/";

    private static final DateTimeFormatter TARIH = DateTimeFormatter.ofPattern("uuuu-MM-dd").withResolverStyle(ResolverStyle.STRICT);
    private static final DateTimeFormatter SAAT = DateTimeFormatter.ofPattern("HH:mm[:ss]").withResolverStyle(ResolverStyle.STRICT);

    public record RandevuIstegi(Object hastaId, String tarih, String saat, String hastane, String brans,
                                Object doktorId, String doktorAdSoyad, Object receteId, String notlar) {
    }

    private final IstemciVeriDeposu depo;

    public IstemciVeriController(IstemciVeriDeposu depo) {
        this.depo = depo;
    }

    @GetMapping("/api/auth/hastalar")
    public Mono<Map<String, Object>> hastalar(@AuthenticationPrincipal Jwt jwt) {
        long kullaniciId = kullaniciId(jwt);
        return veritabani(() -> {
            Map<String, Object> cevap = new LinkedHashMap<>();
            cevap.put("kullaniciId", kullaniciId);
            cevap.put("hastalar", depo.kullaniciHastalari(kullaniciId));
            return cevap;
        });
    }

    @GetMapping("/api/randevular")
    public Mono<Map<String, Object>> randevular(@AuthenticationPrincipal Jwt jwt,
                                                @RequestParam(value = "hastaId", required = false) String hastaIdMetni) {
        long kullaniciId = kullaniciId(jwt);
        Long hastaId = hastaId(hastaIdMetni);
        return veritabani(() -> {
            if (hastaId != null) {
                if (!depo.hastaVarMi(hastaId)) {
                    throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Hasta bulunamadı.");
                }
                if (!depo.erisimVarMi(hastaId, kullaniciId)) {
                    throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Bu hastanın randevularını görme yetkiniz yok.");
                }
            }
            Map<String, Object> cevap = new LinkedHashMap<>();
            cevap.put("hastaId", hastaId);
            cevap.put("mhrsUrl", MHRS_URL);
            cevap.put("randevular", depo.randevular(kullaniciId, hastaId));
            return cevap;
        });
    }

    @PostMapping("/api/randevular")
    public Mono<ResponseEntity<Map<String, Object>>> randevuEkle(@AuthenticationPrincipal Jwt jwt,
                                                                  @RequestBody(required = false) RandevuIstegi istek) {
        long kullaniciId = kullaniciId(jwt);
        if (istek == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "İstek gövdesi zorunludur.");
        }
        Long hastaId = kimlik(istek.hastaId(), "hastaId", true);
        Integer doktorId = tamSayi(kimlik(istek.doktorId(), "doktorId", false));
        Integer receteId = tamSayi(kimlik(istek.receteId(), "receteId", false));
        LocalDate tarih = tarih(istek.tarih());
        LocalTime saat = saat(istek.saat());
        String hastane = metin(istek.hastane(), "hastane", 120, true);
        String brans = metin(istek.brans(), "brans", 80, true);
        String doktorAdSoyad = metin(istek.doktorAdSoyad(), "doktorAdSoyad", 130, false);
        String notlar = metin(istek.notlar(), "notlar", 500, false);

        return veritabani(() -> depo.randevuEkle(kullaniciId, hastaId, tarih, saat, hastane, brans,
                        doktorId, doktorAdSoyad, receteId, notlar))
                .map(kayit -> ResponseEntity.status(HttpStatus.CREATED).body(kayit));
    }

    @PostMapping("/api/randevular/{randevuId}/iptal")
    public Mono<Map<String, Object>> randevuIptal(@AuthenticationPrincipal Jwt jwt,
                                                  @PathVariable String randevuId) {
        long kullaniciId = kullaniciId(jwt);
        Long id = kimlik(randevuId, "randevuId", true);
        return veritabani(() -> depo.randevuIptal(kullaniciId, id));
    }

    private static long kullaniciId(Jwt jwt) {
        try {
            return Long.parseLong(jwt.getSubject());
        } catch (RuntimeException e) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Token kullanıcı kimliği geçersiz.");
        }
    }

    private static Long hastaId(String metin) {
        return kimlik(metin, "hastaId", false);
    }

    private static Long kimlik(Object deger, String alan, boolean zorunlu) {
        if (deger == null || (deger instanceof String s && s.isBlank())) {
            if (zorunlu) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, alan + " zorunludur ve pozitif tam sayı olmalıdır.");
            }
            return null;
        }
        String metin;
        if (deger instanceof Integer || deger instanceof Long) {
            metin = deger.toString();
        } else if (deger instanceof String s) {
            metin = s.trim();
        } else {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, alan + " pozitif tam sayı olmalıdır.");
        }
        if (!metin.matches("[1-9][0-9]{0,9}")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, alan + " pozitif tam sayı olmalıdır.");
        }
        long sayi = Long.parseLong(metin);
        if (sayi > Integer.MAX_VALUE) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, alan + " pozitif tam sayı olmalıdır.");
        }
        return sayi;
    }

    private static Integer tamSayi(Long deger) {
        return deger == null ? null : deger.intValue();
    }

    private static LocalDate tarih(String metin) {
        if (metin == null || metin.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "tarih zorunludur (YYYY-AA-GG).");
        }
        try {
            return LocalDate.parse(metin.trim(), TARIH);
        } catch (DateTimeParseException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "tarih YYYY-AA-GG biçiminde geçerli bir tarih olmalıdır.");
        }
    }

    private static LocalTime saat(String metin) {
        if (metin == null || metin.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "saat zorunludur (SS:DD).");
        }
        try {
            return LocalTime.parse(metin.trim(), SAAT).withSecond(0).withNano(0);
        } catch (DateTimeParseException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "saat SS:DD biçiminde geçerli bir saat olmalıdır.");
        }
    }

    private static String metin(String deger, String alan, int enFazla, boolean zorunlu) {
        if (deger == null || deger.isBlank()) {
            if (zorunlu) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, alan + " zorunludur.");
            }
            return null;
        }
        String temiz = deger.trim();
        if (temiz.length() > enFazla) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, alan + " en fazla " + enFazla + " karakter olabilir.");
        }
        return temiz;
    }

    private static <T> Mono<T> veritabani(Callable<T> islem) {
        return Mono.fromCallable(islem)
                .onErrorMap(DataAccessException.class, IstemciVeriController::veritabaniHatasi)
                .subscribeOn(Schedulers.boundedElastic());
    }

    static ResponseStatusException veritabaniHatasi(DataAccessException e) {
        for (Throwable neden = e; neden != null; neden = neden.getCause()) {
            if (neden instanceof SQLException sql) {
                HttpStatus durum = switch (sql.getErrorCode()) {
                    case 50070 -> HttpStatus.NOT_FOUND;
                    case 50071 -> HttpStatus.FORBIDDEN;
                    case 50072 -> HttpStatus.BAD_REQUEST;
                    case 50073, 2601, 2627 -> HttpStatus.CONFLICT;
                    default -> null;
                };
                if (durum != null) {
                    return new ResponseStatusException(durum, sql.getMessage(), e);
                }
                if (sql.getErrorCode() == 8152 || sql.getErrorCode() == 2628) {
                    return new ResponseStatusException(HttpStatus.BAD_REQUEST, "Girilen alanlardan biri izin verilen uzunluğu aşıyor.", e);
                }
            }
        }
        return new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Veritabanına bağlanılamadı.", e);
    }
}
