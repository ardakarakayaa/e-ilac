/* =====================================================================
   e-İlaç | 26 - Doktorun kendi hasta kaydı ve eczaneden ayırtma yetkisi
   Mevcut veritabanına uygulanabilir (npm run db:guncelle).

   Doktor hesabının Hasta satırı yoksa oluşturulur; böylece doktor
   "işlem yapılacak kişi" listesinde kendisini seçebilir.
   fn_AyirtmaYetkisi: hasta, ilaç ekleme yetkili yakın, ADMIN ve
   reçetesini yazdığı hastaya erişen DOKTOR eczaneden ayırtma açabilir.
   İlaç listesine ekleme (fn_IlacEklemeYetkisi) doktor için kapalı kalır.
   ===================================================================== */
USE EIlacDB;
GO
SET NOCOUNT ON;

INSERT INTO dbo.Hasta (KullaniciId, Ad, Soyad, DogumTarihi, Cinsiyet, OnayModu)
SELECT k.KullaniciId, k.Ad, k.Soyad, CAST('1980-01-01' AS DATE), 'B', 'HASTA'
FROM dbo.Kullanici k
JOIN dbo.Rol r ON r.RolId = k.RolId
WHERE r.Kod = 'DOKTOR'
  AND k.AktifMi = 1
  AND NOT EXISTS (SELECT 1 FROM dbo.Hasta h WHERE h.KullaniciId = k.KullaniciId);
GO

CREATE OR ALTER FUNCTION dbo.fn_AyirtmaYetkisi (@HastaId INT, @KullaniciId INT)
RETURNS BIT
AS
BEGIN
    IF dbo.fn_IlacEklemeYetkisi(@HastaId, @KullaniciId) = 1 RETURN 1;
    IF dbo.fn_AktifRolKodu(@KullaniciId) = 'DOKTOR'
       AND dbo.fn_HastaErisimVarMi(@HastaId, @KullaniciId) = 1 RETURN 1;
    RETURN 0;
END;
GO

IF EXISTS (SELECT 1 FROM dbo.Kullanici WHERE Eposta = 'dr.can@eilac.local')
   AND NOT EXISTS (
        SELECT 1 FROM dbo.Hasta h
        JOIN dbo.Kullanici k ON k.KullaniciId = h.KullaniciId
        WHERE k.Eposta = 'dr.can@eilac.local')
    THROW 50099, N'Doktor hesabına kendi hasta kaydı eklenemedi.', 1;

IF dbo.fn_AyirtmaYetkisi(1, 4) <> 1
    THROW 50099, N'Doktor reçete yazdığı hasta adına ayırtma yapabilmeli.', 1;
IF dbo.fn_IlacEklemeYetkisi(1, 4) <> 0
    THROW 50099, N'Doktor ilaç listesine bu yoldan eklememelidir.', 1;

PRINT N'26_doktor_hasta_ayirtma.sql: doktor hasta kaydı ve ayırtma yetkisi hazır.';
GO
