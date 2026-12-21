package com.eilac.gateway.istemci;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import java.sql.SQLException;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.http.MediaType;
import org.springframework.jdbc.UncategorizedSQLException;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.reactive.server.WebTestClient;

import com.eilac.gateway.auth.KullaniciDeposu;
import com.eilac.gateway.guvenlik.JwtUretici;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
class IstemciVeriControllerTesti {

    @Value("${local.server.port}")
    int port;

    WebTestClient istemci;

    @BeforeEach
    void kur() {
        istemci = WebTestClient.bindToServer().baseUrl("http://localhost:" + port).build();
    }

    @Autowired
    JwtUretici jwtUretici;

    @MockitoBean
    KullaniciDeposu kullaniciDeposu;

    @MockitoBean
    IstemciVeriDeposu depo;

    String token(long id, String rol) {
        return "Bearer " + jwtUretici.uret(id, rol, "Test Kullanıcı");
    }

    static Map<String, Object> satir(Object... alanlar) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < alanlar.length; i += 2) {
            m.put((String) alanlar[i], alanlar[i + 1]);
        }
        return m;
    }

    @Test
    void tokenOlmadanHastaVeRandevuListesi401() {
        istemci.get().uri("/api/auth/hastalar").exchange().expectStatus().isUnauthorized();
        istemci.get().uri("/api/randevular").exchange().expectStatus().isUnauthorized();
        istemci.post().uri("/api/randevular").contentType(MediaType.APPLICATION_JSON).bodyValue("{}")
                .exchange().expectStatus().isUnauthorized();
        istemci.post().uri("/api/randevular/1/iptal").exchange().expectStatus().isUnauthorized();
    }

    @Test
    void kullanicininHastalariListelenir() {
        given(depo.kullaniciHastalari(3)).willReturn(List.of(
                satir("hastaId", 1, "adSoyad", "Ayşe Yılmaz", "iliski", "YAKIN")));

        istemci.get().uri("/api/auth/hastalar").header("Authorization", token(3, "YAKIN")).exchange()
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.kullaniciId").isEqualTo(3)
                .jsonPath("$.hastalar[0].hastaId").isEqualTo(1)
                .jsonPath("$.hastalar[0].iliski").isEqualTo("YAKIN");
    }

    @Test
    void randevularHastaFiltresiyleListelenir() {
        given(depo.hastaVarMi(1)).willReturn(true);
        given(depo.erisimVarMi(1, 2)).willReturn(true);
        given(depo.randevular(2, 1L)).willReturn(List.of(
                satir("randevuAnahtari", "KONTROL-1", "tur", "KONTROL", "receteId", 1,
                        "hastaId", 1, "tarih", "2026-12-28", "durum", "YAKLASIYOR", "doktorAdSoyad", "Can Öztürk"),
                satir("randevuId", 1, "randevuAnahtari", "RANDEVU-1", "tur", "RANDEVU",
                        "hastaId", 1, "tarih", "2026-12-31", "saat", "10:30", "durum", "PLANLANDI", "kaynak", "ORNEK")));

        istemci.get().uri("/api/randevular?hastaId=1").header("Authorization", token(2, "HASTA")).exchange()
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.hastaId").isEqualTo(1)
                .jsonPath("$.mhrsUrl").isEqualTo("https://www.mhrs.gov.tr/")
                .jsonPath("$.randevular[0].randevuAnahtari").isEqualTo("KONTROL-1")
                .jsonPath("$.randevular[0].tarih").isEqualTo("2026-12-28")
                .jsonPath("$.randevular[0].durum").isEqualTo("YAKLASIYOR")
                .jsonPath("$.randevular[1].randevuAnahtari").isEqualTo("RANDEVU-1")
                .jsonPath("$.randevular[1].saat").isEqualTo("10:30")
                .jsonPath("$.randevular[1].kaynak").isEqualTo("ORNEK");
    }

    @Test
    void hastaIdVerilmezseErisilebilirHastalarinRandevulariDoner() {
        given(depo.randevular(eq(1L), isNull())).willReturn(List.of());

        istemci.get().uri("/api/randevular").header("Authorization", token(1, "ADMIN")).exchange()
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.hastaId").isEmpty()
                .jsonPath("$.randevular.length()").isEqualTo(0);
        verify(depo).randevular(eq(1L), isNull());
    }

    @Test
    void yetkisizHasta403OlmayanHasta404GecersizHastaId400() {
        given(depo.hastaVarMi(1)).willReturn(true);
        given(depo.erisimVarMi(1, 5)).willReturn(false);
        given(depo.hastaVarMi(99)).willReturn(false);

        istemci.get().uri("/api/randevular?hastaId=1").header("Authorization", token(5, "HASTA")).exchange()
                .expectStatus().isForbidden();
        istemci.get().uri("/api/randevular?hastaId=99").header("Authorization", token(2, "HASTA")).exchange()
                .expectStatus().isNotFound();
        istemci.get().uri("/api/randevular?hastaId=abc").header("Authorization", token(2, "HASTA")).exchange()
                .expectStatus().isBadRequest();
        istemci.get().uri("/api/randevular?hastaId=0").header("Authorization", token(2, "HASTA")).exchange()
                .expectStatus().isBadRequest();
        verify(depo, never()).randevular(anyLong(), eq(1L));
    }

    static final String GECERLI_GOVDE = """
            {"hastaId": 1, "tarih": "2027-01-05", "saat": "09:15", "hastane": "Kadıköy Devlet Hastanesi",
             "brans": "İç Hastalıkları", "doktorId": 1, "receteId": 1, "notlar": "MHRS randevusu"}
            """;

    @Test
    void hastaRandevuKaydederVe201Doner() {
        given(depo.randevuEkle(eq(2L), eq(1L), eq(LocalDate.of(2027, 1, 5)), eq(LocalTime.of(9, 15)),
                eq("Kadıköy Devlet Hastanesi"), eq("İç Hastalıkları"), eq(1), isNull(), eq(1), eq("MHRS randevusu")))
                .willReturn(satir("randevuId", 2, "randevuAnahtari", "RANDEVU-2", "tur", "RANDEVU",
                        "kaynak", "HASTA", "saat", "09:15", "durum", "PLANLANDI"));

        istemci.post().uri("/api/randevular").header("Authorization", token(2, "HASTA"))
                .contentType(MediaType.APPLICATION_JSON).bodyValue(GECERLI_GOVDE)
                .exchange()
                .expectStatus().isCreated()
                .expectBody()
                .jsonPath("$.randevuId").isEqualTo(2)
                .jsonPath("$.kaynak").isEqualTo("HASTA")
                .jsonPath("$.saat").isEqualTo("09:15");
    }

    @Test
    void gecersizRandevuGovdesi400() {
        String[] govdeler = {
                "{}",
                """
                {"hastaId": 1, "tarih": "2027-02-30", "saat": "09:15", "hastane": "H", "brans": "B"}
                """,
                """
                {"hastaId": 1, "tarih": "2027-01-05", "saat": "25:15", "hastane": "H", "brans": "B"}
                """,
                """
                {"hastaId": 1, "tarih": "2027-01-05", "saat": "09:15", "hastane": " ", "brans": "B"}
                """,
                """
                {"hastaId": "abc", "tarih": "2027-01-05", "saat": "09:15", "hastane": "H", "brans": "B"}
                """,
                """
                {"hastaId": 1.5, "tarih": "2027-01-05", "saat": "09:15", "hastane": "H", "brans": "B"}
                """
        };
        for (String govde : govdeler) {
            istemci.post().uri("/api/randevular").header("Authorization", token(2, "HASTA"))
                    .contentType(MediaType.APPLICATION_JSON).bodyValue(govde)
                    .exchange().expectStatus().isBadRequest();
        }
        verify(depo, never()).randevuEkle(anyLong(), anyLong(), any(), any(), any(), any(), any(), any(), any(), any());
    }

    @Test
    void sqlYetkiVeKuralHatalariHttpDurumunaCevrilir() {
        given(depo.randevuEkle(eq(5L), eq(1L), any(), any(), any(), any(), any(), any(), any(), any()))
                .willThrow(sqlHatasi(50071, "Bu hasta için randevu kaydetme yetkiniz yok."));
        given(depo.randevuEkle(eq(2L), eq(1L), any(), any(), any(), any(), any(), any(), any(), any()))
                .willThrow(sqlHatasi(50073, "Bu hastanın aynı tarih ve saatte planlanmış bir randevusu zaten var."));
        given(depo.randevuIptal(2, 99)).willThrow(sqlHatasi(50070, "Randevu bulunamadı."));
        given(depo.randevuIptal(2, 3)).willThrow(sqlHatasi(50072, "Geçersiz."));

        istemci.post().uri("/api/randevular").header("Authorization", token(5, "HASTA"))
                .contentType(MediaType.APPLICATION_JSON).bodyValue(GECERLI_GOVDE)
                .exchange().expectStatus().isForbidden()
                .expectBody()
                .jsonPath("$.status").isEqualTo(403)
                .jsonPath("$.message").isEqualTo("Bu hasta için randevu kaydetme yetkiniz yok.");
        istemci.post().uri("/api/randevular").header("Authorization", token(2, "HASTA"))
                .contentType(MediaType.APPLICATION_JSON).bodyValue(GECERLI_GOVDE)
                .exchange().expectStatus().isEqualTo(409);
        istemci.post().uri("/api/randevular/99/iptal").header("Authorization", token(2, "HASTA"))
                .exchange().expectStatus().isNotFound();
        istemci.post().uri("/api/randevular/3/iptal").header("Authorization", token(2, "HASTA"))
                .exchange().expectStatus().isBadRequest();
        istemci.post().uri("/api/randevular/abc/iptal").header("Authorization", token(2, "HASTA"))
                .exchange().expectStatus().isBadRequest();
    }

    @Test
    void randevuIptalEdilir() {
        given(depo.randevuIptal(3, 2)).willReturn(satir("randevuId", 2, "durum", "IPTAL", "iptalEdilebilir", false));

        istemci.post().uri("/api/randevular/2/iptal").header("Authorization", token(3, "YAKIN"))
                .exchange().expectStatus().isOk()
                .expectBody()
                .jsonPath("$.randevuId").isEqualTo(2)
                .jsonPath("$.durum").isEqualTo("IPTAL");
    }

    static UncategorizedSQLException sqlHatasi(int kod, String mesaj) {
        return new UncategorizedSQLException("yordam", "EXEC", new SQLException(mesaj, "S0001", kod));
    }

    @Test
    void veritabaniYoksa503() {
        given(depo.kullaniciHastalari(2)).willThrow(new DataAccessResourceFailureException("baglanti yok"));

        istemci.get().uri("/api/auth/hastalar").header("Authorization", token(2, "HASTA")).exchange()
                .expectStatus().isEqualTo(503);
    }
}
