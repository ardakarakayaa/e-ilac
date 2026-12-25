package com.eilac.gateway.log;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Gateway isteklerini dbo.ServisCagriLog tablosuna ekler. Yazma hatası isteği düşürmez;
 * tablo yalnız ekleme kabul eder (rol_uygulama UPDATE yasağı).
 */
@Repository
public class ServisCagriLogDeposu {

    private static final Logger log = LoggerFactory.getLogger(ServisCagriLogDeposu.class);

    private final JdbcClient jdbc;

    public ServisCagriLogDeposu(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public void yaz(CagriKaydi kayit) {
        try {
            yazSatir(kayit, kayit.kullaniciId());
        } catch (DataAccessException ilk) {
            if (kayit.kullaniciId() != null) {
                try {
                    yazSatir(kayit, null);
                    return;
                } catch (DataAccessException ikinci) {
                    log.debug("ServisCagriLog yazılamadı: {}", ikinci.getMessage());
                    return;
                }
            }
            log.debug("ServisCagriLog yazılamadı: {}", ilk.getMessage());
        }
    }

    private void yazSatir(CagriKaydi kayit, Integer kullaniciId) {
        var sorgu = jdbc.sql("""
                INSERT INTO dbo.ServisCagriLog
                    (KorelasyonId, Servis, Islem, Protokol, HttpDurum, SureMs, KullaniciId)
                VALUES (:korelasyon, :servis, :islem, :protokol, :durum, :sure, :kullanici)
                """)
                .param("korelasyon", kayit.korelasyonId())
                .param("servis", kayit.servis())
                .param("islem", kayit.islem())
                .param("protokol", kayit.protokol())
                .param("durum", kayit.httpDurum())
                .param("sure", kayit.sureMs());
        if (kullaniciId == null) {
            sorgu = sorgu.param("kullanici", null);
        } else {
            sorgu = sorgu.param("kullanici", kullaniciId);
        }
        sorgu.update();
    }
}
