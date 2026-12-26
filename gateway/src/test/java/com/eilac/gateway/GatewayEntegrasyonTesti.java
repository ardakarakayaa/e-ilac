package com.eilac.gateway;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.nullable;
import static org.mockito.BDDMockito.given;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicReference;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.reactive.server.WebTestClient;

import com.eilac.gateway.auth.KullaniciDeposu;
import com.eilac.gateway.guvenlik.JwtUretici;
import com.sun.net.httpserver.HttpServer;

import eilac.Doz.Bos;
import eilac.Doz.DozAlindiCevap;
import eilac.Doz.DozAlindiIstek;
import eilac.Doz.DozErteleCevap;
import eilac.Doz.DozErteleIstek;
import eilac.Doz.DozKaydi;
import eilac.Doz.DozListesi;
import eilac.Doz.HastaDozIstek;
import eilac.Doz.Saglik;
import eilac.Doz.UyarilarCevap;
import eilac.DozServiceGrpc;
import io.grpc.Server;
import io.grpc.ServerBuilder;
import io.grpc.Status;
import io.grpc.stub.StreamObserver;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
class GatewayEntegrasyonTesti {

    /** Sahte HTTP servisi: aldığı yol ve kimlik başlıklarını geri döner (Sıla/Burak servisleri yerine). */
    static HttpServer sahteHttp;
    static Server sahteDoz;
    static final AtomicReference<DozAlindiIstek> sonDozIstegi = new AtomicReference<>();
    static final AtomicReference<DozErteleIstek> sonErteleIstegi = new AtomicReference<>();
    static final AtomicReference<HastaDozIstek> sonGecmisIstegi = new AtomicReference<>();

    @DynamicPropertySource
    static void servisleriBaslat(DynamicPropertyRegistry registry) throws IOException {
        sahteHttp = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        sahteHttp.createContext("/", ex -> {
            String govde = "yol=" + ex.getRequestURI().getPath()
                    + ";kullanici=" + ex.getRequestHeaders().getFirst("X-Kullanici-Id")
                    + ";rol=" + ex.getRequestHeaders().getFirst("X-Kullanici-Rol")
                    + ";korelasyon=" + (ex.getRequestHeaders().getFirst("X-Correlation-Id") != null)
                    + ";auth=" + (ex.getRequestHeaders().getFirst("Authorization") != null);
            byte[] b = govde.getBytes(StandardCharsets.UTF_8);
            ex.sendResponseHeaders(200, b.length);
            ex.getResponseBody().write(b);
            ex.close();
        });
        sahteHttp.createContext("/korelasyon", ex -> {
            String gelen = ex.getRequestHeaders().getFirst("X-Correlation-Id");
            if (gelen != null) {
                ex.getResponseHeaders().add("X-Correlation-Id", gelen);
            }
            byte[] b = "ok".getBytes(StandardCharsets.UTF_8);
            ex.sendResponseHeaders(200, b.length);
            ex.getResponseBody().write(b);
            ex.close();
        });
        sahteHttp.createContext("/yavas", ex -> {
            try {
                Thread.sleep(2000);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            ex.sendResponseHeaders(200, -1);
            ex.close();
        });
        sahteHttp.setExecutor(Executors.newCachedThreadPool());
        sahteHttp.start();

        sahteDoz = ServerBuilder.forPort(0).addService(new DozServiceGrpc.DozServiceImplBase() {
            @Override
            public void ping(Bos request, StreamObserver<Saglik> obs) {
                obs.onNext(Saglik.newBuilder().setDurum("SERVING").build());
                obs.onCompleted();
            }

            @Override
            public void dozAlindi(DozAlindiIstek request, StreamObserver<DozAlindiCevap> obs) {
                sonDozIstegi.set(request);
                obs.onNext(DozAlindiCevap.newBuilder().setDurum("GEC_ALINDI").setKaydirilan(2).setMesaj("ok").build());
                obs.onCompleted();
            }

            @Override
            public void uyarilariCalistir(Bos request, StreamObserver<UyarilarCevap> obs) {
                obs.onNext(UyarilarCevap.newBuilder().setYeni(3).build());
                obs.onCompleted();
            }

            @Override
            public void dozErtele(DozErteleIstek request, StreamObserver<DozErteleCevap> obs) {
                sonErteleIstegi.set(request);
                obs.onNext(DozErteleCevap.newBuilder().setYeniZamanIso("2026-12-01T10:15:00").setMesaj("ertelendi").build());
                obs.onCompleted();
            }

            @Override
            public void bugunkuDozlar(HastaDozIstek request, StreamObserver<DozListesi> obs) {
                if (request.getKullaniciId() == 5) {
                    obs.onError(Status.PERMISSION_DENIED.withDescription("yetki yok").asRuntimeException());
                    return;
                }
                obs.onNext(DozListesi.newBuilder()
                        .addDozlar(DozKaydi.newBuilder().setDozId(7).setIlacAd("Glifor 1000 mg").setDozMiktari(1)
                                .setPlanlananZaman("2026-12-01T08:00:00").setDurum("BEKLIYOR").build())
                        .build());
                obs.onCompleted();
            }

            @Override
            public void dozGecmisi(HastaDozIstek request, StreamObserver<DozListesi> obs) {
                sonGecmisIstegi.set(request);
                obs.onNext(DozListesi.getDefaultInstance());
                obs.onCompleted();
            }
        }).build().start();

        String http = "http://127.0.0.1:" + sahteHttp.getAddress().getPort();
        registry.add("eilac.servisler.prospektus.uri", () -> http);
        registry.add("eilac.servisler.ilacradar.uri", () -> http);
        registry.add("eilac.servisler.ilacradar.zaman-asimi-ms", () -> 1000);
        registry.add("eilac.servisler.openfda.uri", () -> http);
        registry.add("eilac.servisler.takip.uri", () -> http);
        registry.add("eilac.servisler.raporlar.uri", () -> http);
        registry.add("eilac.servisler.yakin.uri", () -> http);
        registry.add("eilac.servisler.asi.uri", () -> http);
        registry.add("eilac.servisler.ilac-tanima.uri", () -> http);
        registry.add("eilac.servisler.doz.adres", () -> "127.0.0.1:" + sahteDoz.getPort());
    }

    @AfterAll
    static void durdur() {
        sahteHttp.stop(0);
        sahteDoz.shutdownNow();
    }

    @Value("${local.server.port}")
    int port;

    @Autowired
    JwtUretici jwtUretici;

    @MockitoBean
    KullaniciDeposu kullaniciDeposu;

    WebTestClient istemci;

    @BeforeEach
    void kur() {
        istemci = WebTestClient.bindToServer().baseUrl("http://localhost:" + port).build();
    }

    String token(long id, String rol) {
        return "Bearer " + jwtUretici.uret(id, rol, "Test Kullanıcı");
    }

    @Test
    void saglikHerkeseAcikVeKorelasyonIdDoner() {
        istemci.get().uri("/actuator/health").exchange()
                .expectStatus().isOk()
                .expectHeader().exists("X-Correlation-Id");
        istemci.get().uri("/api/health").exchange()
                .expectStatus().isOk()
                .expectHeader().exists("X-Correlation-Id")
                .expectBody()
                .jsonPath("$.durum").isEqualTo("UP")
                .jsonPath("$.servis").isEqualTo("api-gateway")
                .jsonPath("$.uygulama").isEqualTo("eilac-gateway");
    }

    @Test
    void tokenOlmadanKorunanYol401() {
        istemci.get().uri("/api/doz/saglik").exchange().expectStatus().isUnauthorized();
        istemci.post().uri("/api/prospektus/sohbet").exchange().expectStatus().isUnauthorized();
        istemci.get().uri("/api/doz/saglik").header("Authorization", "Bearer gecersiz.token.degeri")
                .exchange().expectStatus().isUnauthorized();
    }

    @Test
    void girisBasariliVeHataliSifre() {
        String hash = new BCryptPasswordEncoder().encode("Demo123!");
        given(kullaniciDeposu.epostaIleBul(anyString()))
                .willReturn(Optional.of(new KullaniciDeposu.KullaniciKaydi(2, "Ayşe Yılmaz", "HASTA", hash)));

        String token = istemci.post().uri("/api/auth/giris").contentType(MediaType.APPLICATION_JSON)
                .bodyValue(Map.of("eposta", "ayse@eilac.local", "sifre", "Demo123!"))
                .exchange()
                .expectStatus().isOk()
                .expectBody().jsonPath("$.rol").isEqualTo("HASTA")
                .returnResult().getResponseBody() != null ? "var" : null;
        assertThat(token).isNotNull();

        istemci.post().uri("/api/auth/giris").contentType(MediaType.APPLICATION_JSON)
                .bodyValue(Map.of("eposta", "ayse@eilac.local", "sifre", "yanlis"))
                .exchange().expectStatus().isUnauthorized();
    }

    @Test
    void kayitYeniHastaOturumAcar() {
        given(kullaniciDeposu.hastaKaydet(anyString(), anyString(), anyString(), org.mockito.ArgumentMatchers.nullable(String.class),
                anyString(), org.mockito.ArgumentMatchers.any(), anyString()))
                .willReturn(new KullaniciDeposu.KullaniciKaydi(20, "Yeni Hasta", "HASTA", "hash"));

        istemci.post().uri("/api/auth/kayit").contentType(MediaType.APPLICATION_JSON)
                .bodyValue(Map.of(
                        "ad", "Yeni",
                        "soyad", "Hasta",
                        "eposta", "yeni@eilac.local",
                        "sifre", "Demo123!",
                        "dogumTarihi", "1990-05-01"))
                .exchange()
                .expectStatus().isOk()
                .expectBody().jsonPath("$.rol").isEqualTo("HASTA").jsonPath("$.token").isNotEmpty();
    }

    @Test
    void yetkiliKayitAdmin201Hasta403EksikAlan400Yinelenen409() {
        given(kullaniciDeposu.yetkiliKaydet(anyString(), anyString(), anyString(), nullable(String.class),
                anyString(), anyString(), nullable(String.class), nullable(String.class), nullable(String.class), nullable(String.class)))
                .willReturn(new KullaniciDeposu.YetkiliKayit(30, "Ayşe Doktor", "DOKTOR", "dr.ayse@eilac.local", null));

        istemci.post().uri("/api/auth/kullanicilar").contentType(MediaType.APPLICATION_JSON)
                .bodyValue(Map.of(
                        "ad", "Ayşe", "soyad", "Doktor", "eposta", "dr.ayse@eilac.local",
                        "sifre", "Demo123!", "rol", "DOKTOR", "brans", "Dahiliye", "diplomaNo", "DR-34-9"))
                .exchange()
                .expectStatus().isUnauthorized();

        istemci.post().uri("/api/auth/kullanicilar").header("Authorization", token(2, "HASTA"))
                .contentType(MediaType.APPLICATION_JSON)
                .bodyValue(Map.of(
                        "ad", "Ayşe", "soyad", "Doktor", "eposta", "dr.ayse@eilac.local",
                        "sifre", "Demo123!", "rol", "DOKTOR", "brans", "Dahiliye", "diplomaNo", "DR-34-9"))
                .exchange()
                .expectStatus().isForbidden();

        istemci.post().uri("/api/auth/kullanicilar").header("Authorization", token(1, "ADMIN"))
                .contentType(MediaType.APPLICATION_JSON)
                .bodyValue(Map.of(
                        "ad", "Ayşe", "soyad", "Doktor", "eposta", "dr.ayse@eilac.local",
                        "sifre", "Demo123!", "rol", "DOKTOR"))
                .exchange()
                .expectStatus().isBadRequest();

        istemci.post().uri("/api/auth/kullanicilar").header("Authorization", token(1, "ADMIN"))
                .contentType(MediaType.APPLICATION_JSON)
                .bodyValue(Map.of(
                        "ad", "Zeynep", "soyad", "Eczacı", "eposta", "eczaci.yeni@eilac.local",
                        "sifre", "Demo123!", "rol", "ECZACI"))
                .exchange()
                .expectStatus().isBadRequest();

        istemci.post().uri("/api/auth/kullanicilar").header("Authorization", token(1, "ADMIN"))
                .contentType(MediaType.APPLICATION_JSON)
                .bodyValue(Map.of(
                        "ad", "Ayşe", "soyad", "Doktor", "eposta", "dr.ayse@eilac.local",
                        "sifre", "Demo123!", "rol", "DOKTOR", "brans", "Dahiliye", "diplomaNo", "DR-34-9"))
                .exchange()
                .expectStatus().isCreated()
                .expectBody()
                .jsonPath("$.rol").isEqualTo("DOKTOR")
                .jsonPath("$.eposta").isEqualTo("dr.ayse@eilac.local")
                .jsonPath("$.token").doesNotExist();

        given(kullaniciDeposu.yetkiliKaydet(anyString(), anyString(), anyString(), nullable(String.class),
                anyString(), anyString(), nullable(String.class), nullable(String.class), nullable(String.class), nullable(String.class)))
                .willThrow(new DuplicateKeyException("E-posta kayıtlı"));

        istemci.post().uri("/api/auth/kullanicilar").header("Authorization", token(1, "ADMIN"))
                .contentType(MediaType.APPLICATION_JSON)
                .bodyValue(Map.of(
                        "ad", "Ayşe", "soyad", "Doktor", "eposta", "dr.ayse@eilac.local",
                        "sifre", "Demo123!", "rol", "DOKTOR", "brans", "Dahiliye", "diplomaNo", "DR-34-9"))
                .exchange()
                .expectStatus().isEqualTo(HttpStatus.CONFLICT);
    }

    @Test
    void sifreSifirlamaGecersizKod401() {
        given(kullaniciDeposu.epostaIleBul("ayse@eilac.local"))
                .willReturn(Optional.of(new KullaniciDeposu.KullaniciKaydi(2, "Ayşe Yılmaz", "HASTA", "hash")));
        given(kullaniciDeposu.aktifSifirlama(2)).willReturn(Optional.empty());

        istemci.post().uri("/api/auth/sifre-sifirla").contentType(MediaType.APPLICATION_JSON)
                .bodyValue(Map.of("eposta", "ayse@eilac.local", "kod", "123456", "yeniSifre", "YeniSifre1"))
                .exchange().expectStatus().isUnauthorized();
    }

    @Test
    void benEndpointiTokenBilgisiniDoner() {
        istemci.get().uri("/api/auth/ben").header("Authorization", token(7, "YAKIN")).exchange()
                .expectStatus().isOk()
                .expectBody().jsonPath("$.kullaniciId").isEqualTo(7).jsonPath("$.rol").isEqualTo("YAKIN");
    }

    @Test
    void restIstegiGrpcDozServisineKopruLenir() {
        istemci.get().uri("/api/doz/saglik").header("Authorization", token(2, "HASTA")).exchange()
                .expectStatus().isOk().expectBody().jsonPath("$.durum").isEqualTo("SERVING");

        istemci.post().uri("/api/doz/42/alindi").header("Authorization", token(3, "YAKIN"))
                .contentType(MediaType.APPLICATION_JSON).bodyValue(Map.of("zamanIso", "2026-12-01T10:00:00"))
                .exchange()
                .expectStatus().isOk()
                .expectBody().jsonPath("$.durum").isEqualTo("GEC_ALINDI").jsonPath("$.kaydirilan").isEqualTo(2);

        assertThat(sonDozIstegi.get().getDozId()).isEqualTo(42);
        assertThat(sonDozIstegi.get().getIsaretleyenId()).isEqualTo(3);
    }

    @Test
    void dozErteleVeHastaDozListeleriGrpcyeKopruLenir() {
        istemci.post().uri("/api/doz/42/ertele").header("Authorization", token(2, "HASTA"))
                .contentType(MediaType.APPLICATION_JSON).bodyValue(Map.of("dakika", 30))
                .exchange()
                .expectStatus().isOk()
                .expectBody().jsonPath("$.yeniZaman").isEqualTo("2026-12-01T10:15:00");
        assertThat(sonErteleIstegi.get().getDozId()).isEqualTo(42);
        assertThat(sonErteleIstegi.get().getKullaniciId()).isEqualTo(2);
        assertThat(sonErteleIstegi.get().getDakika()).isEqualTo(30);

        istemci.get().uri("/api/doz/hasta/1/bugun").header("Authorization", token(2, "HASTA")).exchange()
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$[0].dozId").isEqualTo(7)
                .jsonPath("$[0].ilacAd").isEqualTo("Glifor 1000 mg")
                .jsonPath("$[0].durum").isEqualTo("BEKLIYOR");
        istemci.get().uri("/api/doz/hasta/1/bugun").header("Authorization", token(5, "HASTA")).exchange()
                .expectStatus().isForbidden();

        istemci.get().uri("/api/doz/hasta/1/gecmis?gun=7").header("Authorization", token(3, "YAKIN")).exchange()
                .expectStatus().isOk();
        assertThat(sonGecmisIstegi.get().getGun()).isEqualTo(7);
        assertThat(sonGecmisIstegi.get().getKullaniciId()).isEqualTo(3);
    }

    @Test
    void kpiRaporuYalnizAdminVeDoktorYenilemeYalnizAdmin() {
        istemci.get().uri("/api/raporlar/kpi").exchange().expectStatus().isUnauthorized();
        istemci.get().uri("/api/raporlar/kpi").header("Authorization", token(2, "HASTA")).exchange()
                .expectStatus().isForbidden();
        istemci.get().uri("/api/raporlar/kpi").header("Authorization", token(4, "DOKTOR")).exchange()
                .expectStatus().isOk()
                .expectHeader().valueEquals("X-Servis", "raporlar")
                .expectBody(String.class)
                .isEqualTo("yol=/raporlar/kpi;kullanici=4;rol=DOKTOR;korelasyon=true;auth=true");
        istemci.post().uri("/api/raporlar/kpi/yenile").header("Authorization", token(4, "DOKTOR")).exchange()
                .expectStatus().isForbidden();
        istemci.post().uri("/api/raporlar/kpi/yenile").header("Authorization", token(1, "ADMIN")).exchange()
                .expectStatus().isOk();
    }

    @Test
    void talepHaritasiYalnizAdminVeEczaci() {
        istemci.get().uri("/api/ilacradar/talep-haritasi?il=Istanbul").exchange()
                .expectStatus().isUnauthorized();
        istemci.get().uri("/api/ilacradar/talep-haritasi?il=Istanbul").header("Authorization", token(2, "HASTA")).exchange()
                .expectStatus().isForbidden();
        istemci.get().uri("/api/ilacradar/talep-haritasi?il=Istanbul").header("Authorization", token(4, "DOKTOR")).exchange()
                .expectStatus().isForbidden();
        istemci.get().uri("/api/ilacradar/talep-haritasi?il=Istanbul").header("Authorization", token(6, "ECZACI")).exchange()
                .expectStatus().isOk()
                .expectHeader().valueEquals("X-Servis", "ilacradar");
        istemci.get().uri("/api/ilacradar/talep-haritasi?il=Istanbul").header("Authorization", token(1, "ADMIN")).exchange()
                .expectStatus().isOk()
                .expectHeader().valueEquals("X-Servis", "ilacradar");
    }

    @Test
    void vitalUclariTakipServisineYonlendirilir() {
        istemci.get().uri("/api/takip/hasta/1/vitaller?tur=NABIZ").header("Authorization", token(2, "HASTA")).exchange()
                .expectStatus().isOk()
                .expectHeader().valueEquals("X-Servis", "takip")
                .expectBody(String.class)
                .isEqualTo("yol=/hasta/1/vitaller;kullanici=2;rol=HASTA;korelasyon=true;auth=true");
    }

    @Test
    void takipServisineYonlendirilirVeYonetimUcuYalnizAdmin() {
        istemci.get().uri("/api/takip/saglik").exchange().expectStatus().isOk();
        istemci.get().uri("/api/takip/hasta/1/raporlu-ilaclar").exchange().expectStatus().isUnauthorized();
        istemci.get().uri("/api/takip/hasta/1/raporlu-ilaclar").header("Authorization", token(2, "HASTA"))
                .header("X-Kullanici-Id", "999")
                .exchange()
                .expectStatus().isOk()
                .expectHeader().valueEquals("X-Servis", "takip")
                .expectBody(String.class)
                .isEqualTo("yol=/hasta/1/raporlu-ilaclar;kullanici=2;rol=HASTA;korelasyon=true;auth=true");
        istemci.post().uri("/api/takip/yonetim/bildirim-uret").header("Authorization", token(2, "HASTA"))
                .exchange().expectStatus().isForbidden();
        istemci.post().uri("/api/takip/yonetim/bildirim-uret").header("Authorization", token(1, "ADMIN"))
                .exchange().expectStatus().isOk();
    }

    @Test
    void yakinAsiVeIlacTanimaServislerineYonlendirilir() {
        istemci.get().uri("/api/yakin/hasta/1/durum").exchange().expectStatus().isUnauthorized();
        istemci.get().uri("/api/yakin/hasta/1/durum").header("Authorization", token(3, "YAKIN"))
                .header("X-Kullanici-Id", "999")
                .exchange()
                .expectStatus().isOk()
                .expectHeader().valueEquals("X-Servis", "yakin")
                .expectBody(String.class)
                .isEqualTo("yol=/hasta/1/durum;kullanici=3;rol=YAKIN;korelasyon=true;auth=true");
        istemci.delete().uri("/api/yakin/hasta/1/yakinlar/3").header("Authorization", token(2, "HASTA"))
                .exchange().expectStatus().isOk();

        istemci.get().uri("/api/asi/takvim").exchange().expectStatus().isOk()
                .expectBody(String.class).isEqualTo("yol=/takvim;kullanici=null;rol=null;korelasyon=true;auth=false");
        istemci.get().uri("/api/asi/cocuklarim").exchange().expectStatus().isUnauthorized();
        istemci.get().uri("/api/asi/cocuklarim").header("Authorization", token(5, "HASTA"))
                .exchange().expectStatus().isOk().expectHeader().valueEquals("X-Servis", "asi");
        istemci.post().uri("/api/asi/yonetim/bildirim-uret").header("Authorization", token(5, "HASTA"))
                .exchange().expectStatus().isForbidden();

        istemci.get().uri("/api/ilac-tanima/kamera").exchange().expectStatus().isOk()
                .expectHeader().valueEquals("X-Servis", "ilac-tanima");
        istemci.get().uri("/api/ilac-tanima/barkod/8699514010103").exchange().expectStatus().isUnauthorized();
        istemci.get().uri("/api/ilac-tanima/barkod/8699514010103").header("Authorization", token(2, "HASTA"))
                .exchange().expectStatus().isOk()
                .expectBody(String.class).isEqualTo("yol=/barkod/8699514010103;kullanici=2;rol=HASTA;korelasyon=true;auth=true");
        istemci.put().uri("/api/ilac-tanima/yonetim/ilac/1/belge").header("Authorization", token(2, "HASTA"))
                .exchange().expectStatus().isForbidden();
        istemci.put().uri("/api/ilac-tanima/yonetim/ilac/1/belge").header("Authorization", token(1, "ADMIN"))
                .exchange().expectStatus().isOk();
    }

    @Test
    void uyariTetiklemeYalnizAdmin() {
        istemci.post().uri("/api/doz/uyarilar/calistir").header("Authorization", token(2, "HASTA"))
                .exchange().expectStatus().isForbidden();
        istemci.post().uri("/api/doz/uyarilar/calistir").header("Authorization", token(1, "ADMIN"))
                .exchange().expectStatus().isOk().expectBody().jsonPath("$.yeni").isEqualTo(3);
    }

    @Test
    void httpServisineYonlendirmeKimlikBasligiEkler() {
        String govde = istemci.post().uri("/api/prospektus/sohbet")
                .header("Authorization", token(5, "HASTA"))
                .header("X-Kullanici-Id", "999")
                .exchange()
                .expectStatus().isOk()
                .expectHeader().valueEquals("X-Servis", "prospektus")
                .expectBody(String.class).returnResult().getResponseBody();
        assertThat(govde).isEqualTo("yol=/sohbet;kullanici=5;rol=HASTA;korelasyon=true;auth=true");
    }

    @Test
    void herkeseAcikYollarTokensizYonlendirilir() {
        istemci.get().uri("/api/ilacradar/wsdl").header("X-Kullanici-Id", "999").exchange()
                .expectStatus().isOk()
                .expectBody(String.class).isEqualTo("yol=/wsdl;kullanici=null;rol=null;korelasyon=true;auth=false");
        istemci.get().uri("/api/prospektus/saglik").exchange().expectStatus().isOk();
    }

    @Test
    void ilacRadarRestUclariTokenIsterVeYonlendirilir() {
        istemci.get().uri("/api/ilacradar/stok?barkod=8699525095015&il=Istanbul").exchange()
                .expectStatus().isUnauthorized();
        istemci.post().uri("/api/ilacradar/ayirt").exchange().expectStatus().isUnauthorized();
        istemci.get().uri("/api/ilacradar/stok?barkod=8699525095015&il=Istanbul")
                .header("Authorization", token(4, "HASTA"))
                .exchange()
                .expectStatus().isOk()
                .expectHeader().valueEquals("X-Servis", "ilacradar")
                .expectBody(String.class)
                .isEqualTo("yol=/stok;kullanici=4;rol=HASTA;korelasyon=true;auth=true");
    }

    @Test
    void corsCapacitorKokenleriniKabulEder() {
        for (String koken : List.of(
                "http://localhost:5173",
                "capacitor://localhost",
                "https://localhost",
                "http://localhost")) {
            istemci.options().uri("/api/auth/giris")
                    .header("Origin", koken)
                    .header("Access-Control-Request-Method", "POST")
                    .header("Access-Control-Request-Headers", "content-type")
                    .exchange()
                    .expectStatus().isOk()
                    .expectHeader().valueEquals("Access-Control-Allow-Origin", koken);
        }
        istemci.options().uri("/api/auth/giris")
                .header("Origin", "https://evil.example")
                .header("Access-Control-Request-Method", "POST")
                .exchange()
                .expectHeader().doesNotExist("Access-Control-Allow-Origin");
    }

    @Test
    void korelasyonIdGecersizseYenisiUretilir() {
        istemci.get().uri("/api/health").header("X-Correlation-Id", "abc-123").exchange()
                .expectHeader().valueEquals("X-Correlation-Id", "abc-123");
        String yeni = istemci.get().uri("/api/health").header("X-Correlation-Id", "gecersiz deger<>").exchange()
                .returnResult(String.class).getResponseHeaders().getFirst("X-Correlation-Id");
        assertThat(yeni).isNotEqualTo("gecersiz deger<>").matches("^[\\w.:-]{1,64}$");
    }

    @Test
    void servisKorelasyonBasliginiYansitsaDaYanittaBirKezDoner() {
        istemci.get().uri("/api/ilacradar/korelasyon")
                .header("Authorization", token(4, "HASTA"))
                .header("X-Correlation-Id", "kor-tek")
                .exchange()
                .expectStatus().isOk()
                .expectHeader().valueEquals("X-Servis", "ilacradar")
                .expectHeader().valueEquals("X-Correlation-Id", "kor-tek")
                .expectHeader().values("X-Correlation-Id", degerler -> assertThat(degerler).containsExactly("kor-tek"));
    }

    @Test
    void yavasServisZamanAsimiyla504Doner() {
        istemci.get().uri("/api/ilacradar/yavas").header("Authorization", token(4, "HASTA")).exchange()
                .expectStatus().isEqualTo(HttpStatus.GATEWAY_TIMEOUT)
                .expectBody()
                .jsonPath("$.status").isEqualTo(504)
                .jsonPath("$.path").isEqualTo("/api/ilacradar/yavas")
                .jsonPath("$.requestId").exists();
    }

    @Test
    void servisKaydiListelenir() {
        istemci.get().uri("/api/servisler").header("Authorization", token(1, "ADMIN")).exchange()
                .expectStatus().isOk()
                .expectBody().jsonPath("$.length()").isEqualTo(9);
    }

    @Test
    void disApiyeJwtVeKimlikIletilmez() {
        istemci.get().uri("/api/dis/openfda/drug/label.json").exchange().expectStatus().isUnauthorized();
        istemci.get().uri("/api/dis/openfda/drug/label.json?limit=1")
                .header("Authorization", token(5, "HASTA"))
                .exchange()
                .expectStatus().isOk()
                .expectHeader().valueEquals("X-Servis", "openfda")
                .expectBody(String.class)
                .isEqualTo("yol=/drug/label.json;kullanici=null;rol=null;korelasyon=true;auth=false");
    }

    @Test
    void grpcHatalariHttpDurumunaCevrilir() {
        var hata = com.eilac.gateway.doz.DozControllerErisim.cevir(io.grpc.Status.UNAVAILABLE);
        assertThat(hata.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        assertThat(com.eilac.gateway.doz.DozControllerErisim.cevir(io.grpc.Status.PERMISSION_DENIED).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(com.eilac.gateway.doz.DozControllerErisim.cevir(io.grpc.Status.ABORTED).getStatusCode())
                .isEqualTo(HttpStatus.CONFLICT);
    }
}
