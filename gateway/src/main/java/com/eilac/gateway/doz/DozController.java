package com.eilac.gateway.doz;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.function.Function;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import com.eilac.gateway.config.EilacOzellikleri;
import com.eilac.gateway.guvenlik.KorelasyonFiltresi;

import eilac.Doz.Bos;
import eilac.Doz.DozAlindiIstek;
import eilac.Doz.DozErteleIstek;
import eilac.Doz.DozKaydi;
import eilac.Doz.DozListesi;
import eilac.Doz.HastaDozIstek;
import eilac.DozServiceGrpc.DozServiceBlockingStub;
import io.grpc.Metadata;
import io.grpc.Status;
import io.grpc.StatusRuntimeException;
import io.grpc.stub.MetadataUtils;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

/**
 * REST/JSON -> gRPC köprüsü (Osman - DozServisi, kontrat: proto/doz.proto).
 * İşaretleyen / isteyen kullanıcı istemciden değil JWT'den (sub) alınır.
 * X-Correlation-Id, gRPC çağrısına "x-correlation-id" metadata'sı olarak iletilir.
 */
@RestController
@RequestMapping("/api/doz")
public class DozController {

    public record DozAlindiIstegi(String zamanIso) {
    }

    public record DozErteleIstegi(Integer dakika) {
    }

    private static final Metadata.Key<String> KORELASYON =
            Metadata.Key.of("x-correlation-id", Metadata.ASCII_STRING_MARSHALLER);

    private final DozServiceBlockingStub stub;
    private final long zamanAsimiMs;

    public DozController(DozServiceBlockingStub stub, EilacOzellikleri ozellikler) {
        this.stub = stub;
        this.zamanAsimiMs = ozellikler.servisler().get("doz").zamanAsimiMs();
    }

    @GetMapping("/saglik")
    public Mono<Map<String, Object>> saglik(
            @RequestHeader(value = KorelasyonFiltresi.BASLIK, required = false) String korelasyonId) {
        return cagir(korelasyonId, s -> Map.<String, Object>of(
                "servis", "DozServisi", "durum", s.ping(Bos.getDefaultInstance()).getDurum()));
    }

    @PostMapping("/{dozId}/alindi")
    public Mono<Map<String, Object>> dozAlindi(@PathVariable long dozId,
                                               @RequestBody(required = false) DozAlindiIstegi govde,
                                               @AuthenticationPrincipal Jwt jwt,
                                               @RequestHeader(value = KorelasyonFiltresi.BASLIK, required = false) String korelasyonId) {
        DozAlindiIstek istek = DozAlindiIstek.newBuilder()
                .setDozId(dozId)
                .setIsaretleyenId(Long.parseLong(jwt.getSubject()))
                .setZamanIso(govde != null && govde.zamanIso() != null ? govde.zamanIso() : "")
                .build();
        return cagir(korelasyonId, s -> {
            var cevap = s.dozAlindi(istek);
            return Map.<String, Object>of("durum", cevap.getDurum(), "kaydirilan", cevap.getKaydirilan(), "mesaj", cevap.getMesaj());
        });
    }

    /** "Sonra hatırlat": 5-120 dk (boşsa 15). Kurallar: dbo.sp_DozErtele. */
    @PostMapping("/{dozId}/ertele")
    public Mono<Map<String, Object>> dozErtele(@PathVariable long dozId,
                                               @RequestBody(required = false) DozErteleIstegi govde,
                                               @AuthenticationPrincipal Jwt jwt,
                                               @RequestHeader(value = KorelasyonFiltresi.BASLIK, required = false) String korelasyonId) {
        DozErteleIstek istek = DozErteleIstek.newBuilder()
                .setDozId(dozId)
                .setKullaniciId(Long.parseLong(jwt.getSubject()))
                .setDakika(govde != null && govde.dakika() != null ? govde.dakika() : 0)
                .build();
        return cagir(korelasyonId, s -> {
            var cevap = s.dozErtele(istek);
            return Map.<String, Object>of("yeniZaman", cevap.getYeniZamanIso(), "mesaj", cevap.getMesaj());
        });
    }

    @GetMapping("/hasta/{hastaId}/bugun")
    public Mono<List<Map<String, Object>>> bugunkuDozlar(@PathVariable long hastaId,
                                                         @AuthenticationPrincipal Jwt jwt,
                                                         @RequestHeader(value = KorelasyonFiltresi.BASLIK, required = false) String korelasyonId) {
        HastaDozIstek istek = HastaDozIstek.newBuilder()
                .setHastaId(hastaId)
                .setKullaniciId(Long.parseLong(jwt.getSubject()))
                .build();
        return cagir(korelasyonId, s -> liste(s.bugunkuDozlar(istek)));
    }

    @GetMapping("/hasta/{hastaId}/gecmis")
    public Mono<List<Map<String, Object>>> dozGecmisi(@PathVariable long hastaId,
                                                      @RequestParam(defaultValue = "30") int gun,
                                                      @AuthenticationPrincipal Jwt jwt,
                                                      @RequestHeader(value = KorelasyonFiltresi.BASLIK, required = false) String korelasyonId) {
        HastaDozIstek istek = HastaDozIstek.newBuilder()
                .setHastaId(hastaId)
                .setKullaniciId(Long.parseLong(jwt.getSubject()))
                .setGun(gun)
                .build();
        return cagir(korelasyonId, s -> liste(s.dozGecmisi(istek)));
    }

    @PostMapping("/uyarilar/calistir")
    public Mono<Map<String, Object>> uyarilariCalistir(
            @RequestHeader(value = KorelasyonFiltresi.BASLIK, required = false) String korelasyonId) {
        return cagir(korelasyonId, s -> {
            var cevap = s.uyarilariCalistir(Bos.getDefaultInstance());
            return Map.<String, Object>of("yeni", cevap.getYeni(), "hatirlatma", cevap.getHatirlatma(),
                    "uyari", cevap.getUyari(), "kacirilan", cevap.getKacirilan());
        });
    }

    private <T> Mono<T> cagir(String korelasyonId, Function<DozServiceBlockingStub, T> cagri) {
        return Mono.fromCallable(() -> cagri.apply(stubHazirla(korelasyonId)))
                .subscribeOn(Schedulers.boundedElastic())
                .onErrorMap(StatusRuntimeException.class, DozController::httpHatasi);
    }

    private DozServiceBlockingStub stubHazirla(String korelasyonId) {
        DozServiceBlockingStub s = stub.withDeadlineAfter(zamanAsimiMs, TimeUnit.MILLISECONDS);
        if (korelasyonId == null || korelasyonId.isBlank()) {
            return s;
        }
        Metadata metadata = new Metadata();
        metadata.put(KORELASYON, korelasyonId);
        return s.withInterceptors(MetadataUtils.newAttachHeadersInterceptor(metadata));
    }

    static List<Map<String, Object>> liste(DozListesi cevap) {
        return cevap.getDozlarList().stream().map(DozController::dozJson).toList();
    }

    /** proto (snake_case) -> JSON (camelCase). Boş metin alanları null döner. */
    static Map<String, Object> dozJson(DozKaydi d) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("dozId", d.getDozId());
        m.put("ilacAd", d.getIlacAd());
        m.put("dozMiktari", d.getDozMiktari());
        m.put("aclikTokluk", bosIseNull(d.getAclikTokluk()));
        m.put("orijinalZaman", bosIseNull(d.getOrijinalZaman()));
        m.put("planlananZaman", bosIseNull(d.getPlanlananZaman()));
        m.put("gerceklesenZaman", bosIseNull(d.getGerceklesenZaman()));
        m.put("durum", d.getDurum());
        m.put("kaydirmaDakika", d.getKaydirmaDakika());
        m.put("uyariSayisi", d.getUyariSayisi());
        m.put("gecikmeDakika", d.getGecikmeDakika());
        return m;
    }

    private static String bosIseNull(String metin) {
        return metin == null || metin.isEmpty() ? null : metin;
    }

    static ResponseStatusException httpHatasi(StatusRuntimeException e) {
        Status.Code kod = e.getStatus().getCode();
        HttpStatus http = switch (kod) {
            case INVALID_ARGUMENT, FAILED_PRECONDITION, OUT_OF_RANGE -> HttpStatus.BAD_REQUEST;
            case NOT_FOUND -> HttpStatus.NOT_FOUND;
            case PERMISSION_DENIED -> HttpStatus.FORBIDDEN;
            case UNAUTHENTICATED -> HttpStatus.UNAUTHORIZED;
            case ABORTED, ALREADY_EXISTS -> HttpStatus.CONFLICT;
            case DEADLINE_EXCEEDED -> HttpStatus.GATEWAY_TIMEOUT;
            case UNAVAILABLE -> HttpStatus.SERVICE_UNAVAILABLE;
            default -> HttpStatus.BAD_GATEWAY;
        };
        String mesaj = e.getStatus().getDescription() != null ? e.getStatus().getDescription() : "DozServisi hatası: " + kod;
        return new ResponseStatusException(http, mesaj, e);
    }
}
