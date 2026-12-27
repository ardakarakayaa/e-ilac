package com.eilac.gateway.auth;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Optional;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

/** EIlacDB.dbo.Kullanici üzerinden giriş, kayıt ve şifre sıfırlama. eilac_app login'i rol_uygulama (UNMASK) yetkisiyle bağlanır. */
@Repository
public class KullaniciDeposu {

    public record KullaniciKaydi(long kullaniciId, String adSoyad, String rol, String sifreHash) {
    }

    public record YetkiliKayit(long kullaniciId, String ad, String rol, String eposta, String eczaneKodu) {
    }

    public record SifirlamaKaydi(long sifreSifirlamaId, long kullaniciId, String kodHash, LocalDateTime sonKullanma, int deneme) {
    }

    public static class EczaneYokException extends RuntimeException {
        public EczaneYokException() {
            super("Eczane bulunamadı.");
        }
    }

    public static class DiplomaKayitliException extends DuplicateKeyException {
        public DiplomaKayitliException() {
            super("Diploma kayıtlı");
        }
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

    @Transactional
    public KullaniciKaydi hastaKaydet(String ad, String soyad, String eposta, String telefon, String sifreHash,
            LocalDate dogumTarihi, String cinsiyet) {
        if (epostaIleBul(eposta).isPresent() || epostaKayitliMi(eposta)) {
            throw new DuplicateKeyException("E-posta kayıtlı");
        }
        Byte rolId = jdbc.sql("SELECT RolId FROM dbo.Rol WHERE Kod = N'HASTA'")
                .query(Byte.class)
                .optional()
                .orElseThrow(() -> new IllegalStateException("HASTA rolü bulunamadı."));
        long kullaniciId = jdbc.sql("""
                INSERT INTO dbo.Kullanici (RolId, Ad, Soyad, Eposta, Telefon, SifreHash)
                OUTPUT INSERTED.KullaniciId
                VALUES (:rolId, :ad, :soyad, :eposta, :telefon, :sifreHash)
                """)
                .param("rolId", rolId)
                .param("ad", ad)
                .param("soyad", soyad)
                .param("eposta", eposta)
                .param("telefon", telefon)
                .param("sifreHash", sifreHash)
                .query(Long.class)
                .single();
        jdbc.sql("""
                INSERT INTO dbo.Hasta (KullaniciId, Ad, Soyad, DogumTarihi, Cinsiyet, OnayModu)
                VALUES (:kullaniciId, :ad, :soyad, :dogumTarihi, :cinsiyet, N'HASTA')
                """)
                .param("kullaniciId", kullaniciId)
                .param("ad", ad)
                .param("soyad", soyad)
                .param("dogumTarihi", dogumTarihi)
                .param("cinsiyet", cinsiyet)
                .update();
        return new KullaniciKaydi(kullaniciId, ad + " " + soyad, "HASTA", sifreHash);
    }

    @Transactional
    public YetkiliKayit yetkiliKaydet(String ad, String soyad, String eposta, String telefon, String sifreHash,
            String rol, String brans, String kurum, String diplomaNo, String eczaneKodu) {
        if (epostaIleBul(eposta).isPresent() || epostaKayitliMi(eposta)) {
            throw new DuplicateKeyException("E-posta kayıtlı");
        }
        Byte rolId = jdbc.sql("SELECT RolId FROM dbo.Rol WHERE Kod = :rol")
                .param("rol", rol)
                .query(Byte.class)
                .optional()
                .orElseThrow(() -> new IllegalStateException(rol + " rolü bulunamadı."));
        Integer eczaneId = null;
        if ("ECZACI".equals(rol)) {
            eczaneId = jdbc.sql("SELECT EczaneId FROM dbo.Eczane WHERE IlacRadarRefId = :kod")
                    .param("kod", eczaneKodu)
                    .query(Integer.class)
                    .optional()
                    .orElseThrow(EczaneYokException::new);
        }
        if ("DOKTOR".equals(rol)) {
            Integer n = jdbc.sql("SELECT COUNT(*) FROM dbo.Doktor WHERE DiplomaNo = :diploma")
                    .param("diploma", diplomaNo)
                    .query(Integer.class)
                    .single();
            if (n != null && n > 0) {
                throw new DiplomaKayitliException();
            }
        }
        long kullaniciId = jdbc.sql("""
                INSERT INTO dbo.Kullanici (RolId, Ad, Soyad, Eposta, Telefon, SifreHash)
                OUTPUT INSERTED.KullaniciId
                VALUES (:rolId, :ad, :soyad, :eposta, :telefon, :sifreHash)
                """)
                .param("rolId", rolId)
                .param("ad", ad)
                .param("soyad", soyad)
                .param("eposta", eposta)
                .param("telefon", telefon)
                .param("sifreHash", sifreHash)
                .query(Long.class)
                .single();
        if ("DOKTOR".equals(rol)) {
            jdbc.sql("""
                    INSERT INTO dbo.Doktor (KullaniciId, Ad, Soyad, Brans, Kurum, DiplomaNo)
                    VALUES (:kullaniciId, :ad, :soyad, :brans, :kurum, :diplomaNo)
                    """)
                    .param("kullaniciId", kullaniciId)
                    .param("ad", ad)
                    .param("soyad", soyad)
                    .param("brans", brans)
                    .param("kurum", kurum)
                    .param("diplomaNo", diplomaNo)
                    .update();
            jdbc.sql("""
                    INSERT INTO dbo.Hasta (KullaniciId, Ad, Soyad, DogumTarihi, Cinsiyet, OnayModu)
                    VALUES (:kullaniciId, :ad, :soyad, '1980-01-01', 'B', N'HASTA')
                    """)
                    .param("kullaniciId", kullaniciId)
                    .param("ad", ad)
                    .param("soyad", soyad)
                    .update();
        }
        if ("ECZACI".equals(rol)) {
            jdbc.sql("""
                    INSERT INTO dbo.EczaneCalisan (KullaniciId, EczaneId, AktifMi)
                    VALUES (:kullaniciId, :eczaneId, 1)
                    """)
                    .param("kullaniciId", kullaniciId)
                    .param("eczaneId", eczaneId)
                    .update();
        }
        return new YetkiliKayit(kullaniciId, ad + " " + soyad, rol, eposta, "ECZACI".equals(rol) ? eczaneKodu : null);
    }

    public boolean epostaKayitliMi(String eposta) {
        Integer n = jdbc.sql("SELECT COUNT(*) FROM dbo.Kullanici WHERE Eposta = :eposta")
                .param("eposta", eposta)
                .query(Integer.class)
                .single();
        return n != null && n > 0;
    }

    public void sifirlamaKaydet(long kullaniciId, String kodHash, LocalDateTime sonKullanma) {
        jdbc.sql("""
                UPDATE dbo.SifreSifirlama
                SET KullanildiMi = 1
                WHERE KullaniciId = :id AND KullanildiMi = 0
                """)
                .param("id", kullaniciId)
                .update();
        jdbc.sql("""
                INSERT INTO dbo.SifreSifirlama (KullaniciId, KodHash, SonKullanma)
                VALUES (:id, :kodHash, :sonKullanma)
                """)
                .param("id", kullaniciId)
                .param("kodHash", kodHash)
                .param("sonKullanma", sonKullanma)
                .update();
    }

    public Optional<SifirlamaKaydi> aktifSifirlama(long kullaniciId) {
        return jdbc.sql("""
                SELECT TOP (1) SifreSifirlamaId, KullaniciId, KodHash, SonKullanma, Deneme
                FROM dbo.SifreSifirlama
                WHERE KullaniciId = :id AND KullanildiMi = 0
                ORDER BY SifreSifirlamaId DESC
                """)
                .param("id", kullaniciId)
                .query((rs, i) -> new SifirlamaKaydi(
                        rs.getLong("SifreSifirlamaId"),
                        rs.getLong("KullaniciId"),
                        rs.getString("KodHash"),
                        rs.getTimestamp("SonKullanma").toLocalDateTime(),
                        rs.getInt("Deneme")))
                .optional();
    }

    public void sifirlamaDenemeArtir(long sifreSifirlamaId) {
        jdbc.sql("UPDATE dbo.SifreSifirlama SET Deneme = Deneme + 1 WHERE SifreSifirlamaId = :id")
                .param("id", sifreSifirlamaId)
                .update();
    }

    @Transactional
    public void sifreGuncelle(long kullaniciId, long sifreSifirlamaId, String sifreHash) {
        jdbc.sql("UPDATE dbo.Kullanici SET SifreHash = :hash WHERE KullaniciId = :id")
                .param("hash", sifreHash)
                .param("id", kullaniciId)
                .update();
        jdbc.sql("UPDATE dbo.SifreSifirlama SET KullanildiMi = 1 WHERE SifreSifirlamaId = :id")
                .param("id", sifreSifirlamaId)
                .update();
    }
}
