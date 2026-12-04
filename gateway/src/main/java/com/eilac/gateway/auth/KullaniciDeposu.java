package com.eilac.gateway.auth;

import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** EIlacDB.dbo.Kullanici üzerinden giriş doğrulaması. eilac_app login'i rol_uygulama (UNMASK) yetkisiyle bağlanır. */
@Repository
public class KullaniciDeposu {

    public record KullaniciKaydi(long kullaniciId, String adSoyad, String rol, String sifreHash) {
    }

    private final JdbcClient jdbc;

    public KullaniciDeposu(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<KullaniciKaydi> epostaIleBul(String eposta) {
        return jdbc.sql("""
                SELECT k.KullaniciId, k.Ad + N' ' + k.Soyad AS AdSoyad, r.Kod AS Rol, k.SifreHash
                FROM dbo.Kullanici k
                JOIN dbo.Rol r ON r.RolId = k.RolId
                WHERE k.Eposta = :eposta AND k.AktifMi = 1
                """)
                .param("eposta", eposta)
                .query((rs, i) -> new KullaniciKaydi(
                        rs.getLong("KullaniciId"), rs.getString("AdSoyad"), rs.getString("Rol"), rs.getString("SifreHash")))
                .optional();
    }

    public void sonGirisiGuncelle(long kullaniciId) {
        jdbc.sql("UPDATE dbo.Kullanici SET SonGirisZamani = SYSDATETIME() WHERE KullaniciId = :id")
                .param("id", kullaniciId)
                .update();
    }
}
