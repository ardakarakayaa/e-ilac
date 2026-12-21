/* =====================================================================
   e-İlaç | 13 - Randevu listesi ve kullanıcının erişebildiği hastalar
   Mevcut tablolara dokunmaz. Tekrar çalıştırılabilir.

   Randevu kaynağı: dbo.Recete.KontrolTarihi
     Kontrol tarihi reçeteye bağlıdır ve dbo.sp_ReceteKontrolGuncelle ile yazılır.
     Reçeteyi yazan doktor, ADMIN, hasta veya onay yetkili yakın girebilir.
     Raporlu olmayan reçetelerin kontrol tarihi de listelenir.
     dbo.Randevu tablosu varsa (15_randevu_tablosu.sql) görünüm o scriptteki birleşik
     tanımıyla bırakılır; bu script onu eski haline döndürmez.

   vw_Randevular          : kontrol randevuları, doktor ve durum bilgisiyle
   fn_KullaniciHastalari  : giriş yapan kullanıcının görebileceği hastalar
                            (web ve mobil istemci hastaId değerini buradan alır)
   ===================================================================== */
USE EIlacDB;
GO

IF OBJECT_ID(N'dbo.Randevu', N'U') IS NULL
EXEC(N'
CREATE OR ALTER VIEW dbo.vw_Randevular
AS
SELECT
    CONCAT(N''KONTROL-'', r.ReceteId) AS RandevuAnahtari,
    CAST(''KONTROL'' AS VARCHAR(10)) AS Tur,
    r.ReceteId,
    r.ReceteNo,
    r.HastaId,
    h.Ad + N'' '' + h.Soyad AS HastaAdSoyad,
    r.DoktorId,
    CASE WHEN dr.DoktorId IS NULL THEN NULL ELSE dr.Ad + N'' '' + dr.Soyad END AS DoktorAdSoyad,
    dr.Brans,
    dr.Kurum,
    r.KontrolTarihi AS Tarih,
    DATEDIFF(DAY, CAST(SYSDATETIME() AS DATE), r.KontrolTarihi) AS KalanGun,
    CASE WHEN r.KontrolTarihi < CAST(SYSDATETIME() AS DATE) THEN ''GECTI''
         WHEN DATEDIFF(DAY, CAST(SYSDATETIME() AS DATE), r.KontrolTarihi) <= 7 THEN ''YAKLASIYOR''
         ELSE ''PLANLANDI'' END AS Durum,
    r.RaporluMu,
    r.Notlar
FROM dbo.Recete r
JOIN dbo.Hasta h ON h.HastaId = r.HastaId
LEFT JOIN dbo.Doktor dr ON dr.DoktorId = r.DoktorId
WHERE r.KontrolTarihi IS NOT NULL;
');
GO

/* Kullanıcının erişebildiği hastalar. Erişim kuralı dbo.fn_HastaErisimVarMi ile aynıdır.
   Iliski: KENDISI | YAKIN | DOKTOR | ADMIN */
CREATE OR ALTER FUNCTION dbo.fn_KullaniciHastalari (@KullaniciId INT)
RETURNS TABLE
AS
RETURN
    SELECT h.HastaId,
           h.Ad,
           h.Soyad,
           h.Ad + N' ' + h.Soyad AS AdSoyad,
           dbo.fn_YasHesapla(h.DogumTarihi, CAST(SYSDATETIME() AS DATE)) AS Yas,
           h.OnayModu,
           CASE
               WHEN h.KullaniciId = @KullaniciId THEN 'KENDISI'
               WHEN EXISTS (SELECT 1 FROM dbo.HastaYakin y
                            WHERE y.HastaId = h.HastaId AND y.YakinKullaniciId = @KullaniciId) THEN 'YAKIN'
               WHEN EXISTS (SELECT 1 FROM dbo.Recete rc
                            JOIN dbo.Doktor d ON d.DoktorId = rc.DoktorId
                            WHERE rc.HastaId = h.HastaId AND d.KullaniciId = @KullaniciId) THEN 'DOKTOR'
               ELSE 'ADMIN'
           END AS Iliski
    FROM dbo.Hasta h
    WHERE dbo.fn_HastaErisimVarMi(h.HastaId, @KullaniciId) = 1;
GO

PRINT N'13_randevu_ve_hasta_listesi.sql: randevu görünümü ve hasta listesi hazır.';
GO
