package com.eilac.gateway.log;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class CagriKaydiTesti {

    @Test
    void dozYoluGrpcOlarakEslesir() {
        CagriKaydi kayit = CagriKaydi.olustur("abc-123", "POST", "/api/doz/7/alindi", null, 200, 12, 2);
        assertThat(kayit.servis()).isEqualTo("doz");
        assertThat(kayit.protokol()).isEqualTo("GRPC");
        assertThat(kayit.islem()).isEqualTo("POST /api/doz/7/alindi");
        assertThat(kayit.korelasyonId()).isEqualTo("abc-123");
        assertThat(kayit.kullaniciId()).isEqualTo(2);
    }

    @Test
    void ilacRadarSoapActionIleSoapOlur() {
        CagriKaydi soap = CagriKaydi.olustur("k1", "POST", "/api/ilacradar/soap", "StokSorgula", 200, 8, null);
        assertThat(soap.protokol()).isEqualTo("SOAP");
        CagriKaydi rest = CagriKaydi.olustur("k1", "GET", "/api/ilacradar/stok", null, 200, 8, 2);
        assertThat(rest.protokol()).isEqualTo("REST");
        assertThat(rest.servis()).isEqualTo("ilacradar");
    }

    @Test
    void uzunYolVeKimlikKisaltilir() {
        String uzun = "/api/takip/" + "x".repeat(100);
        CagriKaydi kayit = CagriKaydi.olustur("a".repeat(80), "GET", uzun, null, 200, -4, 1);
        assertThat(kayit.islem()).hasSize(80);
        assertThat(kayit.korelasyonId()).hasSize(64);
        assertThat(kayit.sureMs()).isZero();
        assertThat(kayit.servis()).isEqualTo("takip");
    }

    @Test
    void gatewayUclariGatewayServisineYazilir() {
        assertThat(CagriKaydi.olustur("h", "GET", "/api/health", null, 200, 3, null).servis()).isEqualTo("gateway");
        assertThat(CagriKaydi.olustur("g", "POST", "/api/auth/giris", null, 200, 20, null).protokol()).isEqualTo("REST");
    }
}
