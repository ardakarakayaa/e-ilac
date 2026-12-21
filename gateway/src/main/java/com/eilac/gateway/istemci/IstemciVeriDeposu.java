package com.eilac.gateway.istemci;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Web ve mobil istemcilerin ortak kullandığı hasta ve randevu sorguları.
 * Hasta erişimi dbo.fn_HastaErisimVarMi, randevular dbo.vw_Randevular üzerinden okunur.
 * Randevu kaydı dbo.sp_RandevuEkle, iptal dbo.sp_RandevuIptal ile yapılır.
 */
@Repository
public class IstemciVeriDeposu {

    private final JdbcClient jdbc;

    public IstemciVeriDeposu(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public List<Map<String, Object>> kullaniciHastalari(long kullaniciId) {
        return jdbc.sql("""
                SELECT HastaId, Ad, Soyad, AdSoyad, Yas, OnayModu, Iliski
                FROM dbo.fn_KullaniciHastalari(:kullaniciId)
                ORDER BY CASE Iliski WHEN 'KENDISI' THEN 0 WHEN 'YAKIN' THEN 1 WHEN 'DOKTOR' THEN 2 ELSE 3 END,
                         AdSoyad, HastaId
                """)
                .param("kullaniciId", kullaniciId)
                .query((rs, i) -> {
                    Map<String, Object> satir = new LinkedHashMap<>();
                    satir.put("hastaId", rs.getInt("HastaId"));
                    satir.put("ad", rs.getString("Ad"));
                    satir.put("soyad", rs.getString("Soyad"));
                    satir.put("adSoyad", rs.getString("AdSoyad"));
                    satir.put("yas", rs.getObject("Yas"));
                    satir.put("onayModu", rs.getString("OnayModu"));
                    satir.put("iliski", rs.getString("Iliski"));
                    return satir;
                })
                .list();
    }

    public boolean hastaVarMi(long hastaId) {
        Integer adet = jdbc.sql("SELECT COUNT(*) FROM dbo.Hasta WHERE HastaId = :hastaId")
                .param("hastaId", hastaId)
                .query(Integer.class)
                .single();
        return adet != null && adet > 0;
    }

    public boolean erisimVarMi(long hastaId, long kullaniciId) {
        Boolean erisim = jdbc.sql("SELECT dbo.fn_HastaErisimVarMi(:hastaId, :kullaniciId)")
                .param("hastaId", hastaId)
                .param("kullaniciId", kullaniciId)
                .query(Boolean.class)
                .single();
        return Boolean.TRUE.equals(erisim);
    }

    /** hastaId null ise kullanıcının erişebildiği tüm hastaların randevuları döner. */
    public List<Map<String, Object>> randevular(long kullaniciId, Long hastaId) {
        return jdbc.sql("""
                SELECT r.RandevuId, r.RandevuAnahtari, r.Tur, r.ReceteId, r.ReceteNo, r.HastaId, r.HastaAdSoyad,
                       r.DoktorId, r.DoktorAdSoyad, r.Brans, r.Kurum,
                       CONVERT(VARCHAR(10), r.Tarih, 23) AS Tarih,
                       CONVERT(VARCHAR(5), r.Saat, 108) AS Saat,
                       r.KalanGun, r.Durum, r.RaporluMu, r.Notlar, r.Kaynak,
                       r.KaydedenKullaniciId, r.IptalEdilebilir
                FROM dbo.vw_Randevular r
                WHERE dbo.fn_HastaErisimVarMi(r.HastaId, :kullaniciId) = 1
                  AND (:hastaId IS NULL OR r.HastaId = :hastaId)
                ORDER BY r.Tarih, r.Saat, r.HastaAdSoyad, r.RandevuAnahtari
                """)
                .param("kullaniciId", kullaniciId)
                .param("hastaId", hastaId)
                .query((rs, i) -> randevuSatiri(rs))
                .list();
    }

    public Map<String, Object> randevuEkle(long kullaniciId, long hastaId, LocalDate tarih, LocalTime saat,
                                           String hastane, String brans, Integer doktorId, String doktorAdSoyad,
                                           Integer receteId, String notlar) {
        return jdbc.sql("""
                EXEC dbo.sp_RandevuEkle
                    @HastaId = :hastaId, @KullaniciId = :kullaniciId, @Tarih = :tarih, @Saat = :saat,
                    @Hastane = :hastane, @Brans = :brans, @DoktorId = :doktorId, @DoktorAdSoyad = :doktorAdSoyad,
                    @ReceteId = :receteId, @Notlar = :notlar;
                """)
                .param("hastaId", hastaId)
                .param("kullaniciId", kullaniciId)
                .param("tarih", tarih)
                .param("saat", saat)
                .param("hastane", hastane)
                .param("brans", brans)
                .param("doktorId", doktorId)
                .param("doktorAdSoyad", doktorAdSoyad)
                .param("receteId", receteId)
                .param("notlar", notlar)
                .query((rs, i) -> randevuSatiri(rs))
                .single();
    }

    public Map<String, Object> randevuIptal(long kullaniciId, long randevuId) {
        return jdbc.sql("EXEC dbo.sp_RandevuIptal @RandevuId = :randevuId, @KullaniciId = :kullaniciId;")
                .param("randevuId", randevuId)
                .param("kullaniciId", kullaniciId)
                .query((rs, i) -> randevuSatiri(rs))
                .single();
    }

    private static Map<String, Object> randevuSatiri(java.sql.ResultSet rs) throws java.sql.SQLException {
        Map<String, Object> satir = new LinkedHashMap<>();
        satir.put("randevuId", rs.getObject("RandevuId"));
        satir.put("randevuAnahtari", rs.getString("RandevuAnahtari"));
        satir.put("tur", rs.getString("Tur"));
        satir.put("receteId", rs.getObject("ReceteId"));
        satir.put("receteNo", rs.getString("ReceteNo"));
        satir.put("hastaId", rs.getInt("HastaId"));
        satir.put("hastaAdSoyad", rs.getString("HastaAdSoyad"));
        satir.put("doktorId", rs.getObject("DoktorId"));
        satir.put("doktorAdSoyad", rs.getString("DoktorAdSoyad"));
        satir.put("brans", rs.getString("Brans"));
        satir.put("kurum", rs.getString("Kurum"));
        satir.put("tarih", rs.getString("Tarih"));
        satir.put("saat", rs.getString("Saat"));
        satir.put("kalanGun", rs.getInt("KalanGun"));
        satir.put("durum", rs.getString("Durum"));
        Object raporlu = rs.getObject("RaporluMu");
        satir.put("raporluMu", raporlu == null ? null : rs.getBoolean("RaporluMu"));
        satir.put("notlar", rs.getString("Notlar"));
        satir.put("kaynak", rs.getString("Kaynak"));
        satir.put("kaydedenKullaniciId", rs.getObject("KaydedenKullaniciId"));
        satir.put("iptalEdilebilir", rs.getBoolean("IptalEdilebilir"));
        return satir;
    }
}
