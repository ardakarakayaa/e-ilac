package com.eilac.gateway.doz;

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
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import com.eilac.gateway.config.EilacOzellikleri;

import eilac.Doz.Bos;
import eilac.Doz.DozAlindiIstek;
import eilac.DozServiceGrpc.DozServiceBlockingStub;
import io.grpc.Status;
import io.grpc.StatusRuntimeException;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

/**
 * REST/JSON -> gRPC köprüsü (Osman - DozServisi, kontrat: proto/doz.proto).
 * İşaretleyen kullanıcı istemciden değil JWT'den (sub) alınır.
 */
@RestController
@RequestMapping("/api/doz")
public class DozController {

    public record DozAlindiIstegi(String zamanIso) {
    }

    private final DozServiceBlockingStub stub;
    private final long zamanAsimiMs;

    public DozController(DozServiceBlockingStub stub, EilacOzellikleri ozellikler) {
        this.stub = stub;
        this.zamanAsimiMs = ozellikler.servisler().get("doz").zamanAsimiMs();
    }

    @GetMapping("/saglik")
    public Mono<Map<String, Object>> saglik() {
        return cagir(s -> Map.of("servis", "DozServisi", "durum", s.ping(Bos.getDefaultInstance()).getDurum()));
    }

    @PostMapping("/{dozId}/alindi")
    public Mono<Map<String, Object>> dozAlindi(@PathVariable long dozId,
                                               @RequestBody(required = false) DozAlindiIstegi govde,
                                               @AuthenticationPrincipal Jwt jwt) {
        DozAlindiIstek istek = DozAlindiIstek.newBuilder()
                .setDozId(dozId)
                .setIsaretleyenId(Long.parseLong(jwt.getSubject()))
                .setZamanIso(govde != null && govde.zamanIso() != null ? govde.zamanIso() : "")
                .build();
        return cagir(s -> {
            var cevap = s.dozAlindi(istek);
            return Map.of("durum", cevap.getDurum(), "kaydirilan", cevap.getKaydirilan(), "mesaj", cevap.getMesaj());
        });
    }

    @PostMapping("/uyarilar/calistir")
    public Mono<Map<String, Object>> uyarilariCalistir() {
        return cagir(s -> Map.of("yeni", s.uyarilariCalistir(Bos.getDefaultInstance()).getYeni()));
    }

    private Mono<Map<String, Object>> cagir(Function<DozServiceBlockingStub, Map<String, Object>> cagri) {
        return Mono.fromCallable(() -> cagri.apply(stub.withDeadlineAfter(zamanAsimiMs, TimeUnit.MILLISECONDS)))
                .subscribeOn(Schedulers.boundedElastic())
                .onErrorMap(StatusRuntimeException.class, DozController::httpHatasi);
    }

    static ResponseStatusException httpHatasi(StatusRuntimeException e) {
        Status.Code kod = e.getStatus().getCode();
        HttpStatus http = switch (kod) {
            case INVALID_ARGUMENT, FAILED_PRECONDITION, OUT_OF_RANGE -> HttpStatus.BAD_REQUEST;
            case NOT_FOUND -> HttpStatus.NOT_FOUND;
            case PERMISSION_DENIED -> HttpStatus.FORBIDDEN;
            case UNAUTHENTICATED -> HttpStatus.UNAUTHORIZED;
            case DEADLINE_EXCEEDED -> HttpStatus.GATEWAY_TIMEOUT;
            case UNAVAILABLE -> HttpStatus.SERVICE_UNAVAILABLE;
            default -> HttpStatus.BAD_GATEWAY;
        };
        String mesaj = e.getStatus().getDescription() != null ? e.getStatus().getDescription() : "DozServisi hatası: " + kod;
        return new ResponseStatusException(http, mesaj, e);
    }
}
