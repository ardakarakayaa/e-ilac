/* =====================================================================
   e-İlaç | 22 - Yakın hesabına kendi hasta kaydı
   Mevcut veritabanına uygulanabilir (npm run db:guncelle).
   YAKIN rolündeki kullanıcının Hasta satırı yoksa oluşturulur.
   Böylece yakın hem kendisini hem yakını olduğu hastayı seçebilir.
   ===================================================================== */
USE EIlacDB;
GO
SET NOCOUNT ON;

INSERT INTO dbo.Hasta (KullaniciId, Ad, Soyad, DogumTarihi, Cinsiyet, OnayModu)
SELECT k.KullaniciId, k.Ad, k.Soyad,
       CASE WHEN k.Eposta = 'mehmet@eilac.local' THEN CAST('1978-03-20' AS DATE) ELSE CAST('1980-01-01' AS DATE) END,
       CASE WHEN k.Eposta = 'mehmet@eilac.local' THEN 'E' ELSE 'B' END,
       'HASTA'
FROM dbo.Kullanici k
JOIN dbo.Rol r ON r.RolId = k.RolId
WHERE r.Kod = 'YAKIN'
  AND k.AktifMi = 1
  AND NOT EXISTS (SELECT 1 FROM dbo.Hasta h WHERE h.KullaniciId = k.KullaniciId);

IF EXISTS (SELECT 1 FROM dbo.Kullanici WHERE Eposta = 'mehmet@eilac.local')
   AND NOT EXISTS (
        SELECT 1 FROM dbo.Hasta h
        JOIN dbo.Kullanici k ON k.KullaniciId = h.KullaniciId
        WHERE k.Eposta = 'mehmet@eilac.local')
    THROW 50099, N'Yakın hesabına kendi hasta kaydı eklenemedi.', 1;

PRINT N'22_yakin_kendi_hasta.sql: yakın hesaplarının kendi hasta kaydı hazır.';
GO
