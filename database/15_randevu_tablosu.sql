/* =====================================================================
   e-İlaç | 15 - Randevu tablosu, kayıt ve iptal
   Tekrar çalıştırılabilir. Mevcut verileri silmez.
   13_randevu_ve_hasta_listesi.sql sonrasında çalışır.

   Randevu almak için kullanıcı MHRS'ye (https://www.mhrs.gov.tr/) yönlendirilir.
   MHRS'de alınan randevu, uygulamada listelenebilmesi için dbo.Randevu tablosuna kaydedilir.

   Kaydı kim girer (Kaynak):
     HASTA  : hastanın kendisi
     YAKIN  : onay yetkisi olan hasta yakını
     DOKTOR : hastaya reçete yazmış doktor
     ADMIN  : yönetici
     ORNEK  : sunum için eklenen örnek kayıt
   Onay yetkisi olmayan yakın randevuyu görebilir, kaydedemez veya iptal edemez.

   dbo.Randevu           : MHRS'den alınan ve uygulamaya kaydedilen randevular
   fn_RandevuYazmaKaynagi: kullanıcının hasta adına randevu yazma yetkisi ve kaynak değeri
   sp_RandevuEkle        : yeni randevu kaydeder
   sp_RandevuIptal       : planlanmış randevuyu iptal eder
   vw_Randevular         : dbo.Randevu kayıtları + reçetedeki kontrol tarihleri

   Hata numaraları:
     50070 kayıt bulunamadı, 50071 yetki yok, 50072 geçersiz giriş, 50073 durum çakışması
   ===================================================================== */
USE EIlacDB;
GO
SET NOCOUNT ON;
GO

IF OBJECT_ID(N'dbo.Randevu', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Randevu (
        RandevuId            INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Randevu PRIMARY KEY,
        HastaId              INT            NOT NULL CONSTRAINT FK_Randevu_Hasta REFERENCES dbo.Hasta(HastaId),
        ReceteId             INT            NULL CONSTRAINT FK_Randevu_Recete REFERENCES dbo.Recete(ReceteId),
        DoktorId             INT            NULL CONSTRAINT FK_Randevu_Doktor REFERENCES dbo.Doktor(DoktorId),
        DoktorAdSoyad        NVARCHAR(130)  NULL,
        Tarih                DATE           NOT NULL,
        Saat                 TIME(0)        NOT NULL,
        Hastane              NVARCHAR(120)  NOT NULL,
        Brans                NVARCHAR(80)   NOT NULL,
        Durum                VARCHAR(12)    NOT NULL CONSTRAINT DF_Randevu_Durum DEFAULT ('PLANLANDI'),
        Kaynak               VARCHAR(10)    NOT NULL,
        KaydedenKullaniciId  INT            NULL CONSTRAINT FK_Randevu_Kaydeden REFERENCES dbo.Kullanici(KullaniciId),
        Notlar               NVARCHAR(500)  NULL,
        OlusturmaZamani      DATETIME2(0)   NOT NULL CONSTRAINT DF_Randevu_Olusturma DEFAULT (SYSDATETIME()),
        IptalZamani          DATETIME2(0)   NULL,
        IptalEdenKullaniciId INT            NULL CONSTRAINT FK_Randevu_IptalEden REFERENCES dbo.Kullanici(KullaniciId),
        CONSTRAINT CK_Randevu_Durum CHECK (Durum IN ('PLANLANDI', 'TAMAMLANDI', 'IPTAL')),
        CONSTRAINT CK_Randevu_Kaynak CHECK (Kaynak IN ('HASTA', 'YAKIN', 'DOKTOR', 'ADMIN', 'ORNEK')),
        CONSTRAINT CK_Randevu_Hastane CHECK (LEN(LTRIM(RTRIM(Hastane))) > 0),
        CONSTRAINT CK_Randevu_Brans CHECK (LEN(LTRIM(RTRIM(Brans))) > 0),
        CONSTRAINT CK_Randevu_Iptal CHECK (
            (Durum = 'IPTAL' AND IptalZamani IS NOT NULL)
            OR (Durum <> 'IPTAL' AND IptalZamani IS NULL))
    );
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Randevu_Hasta_Tarih' AND object_id = OBJECT_ID(N'dbo.Randevu'))
    CREATE NONCLUSTERED INDEX IX_Randevu_Hasta_Tarih
        ON dbo.Randevu (HastaId, Tarih, Saat)
        INCLUDE (Durum, Brans, Hastane, DoktorId, ReceteId);
GO

/* Aynı hastanın aynı tarih ve saatte tek planlanmış randevusu olabilir. İptal edilen kayıt yeni kaydı engellemez. */
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_Randevu_PlanliZaman' AND object_id = OBJECT_ID(N'dbo.Randevu'))
    CREATE UNIQUE NONCLUSTERED INDEX UX_Randevu_PlanliZaman
        ON dbo.Randevu (HastaId, Tarih, Saat)
        WHERE Durum = 'PLANLANDI';
GO

CREATE OR ALTER FUNCTION dbo.fn_RandevuYazmaKaynagi (@HastaId INT, @KullaniciId INT)
RETURNS VARCHAR(10)
AS
BEGIN
    IF @HastaId IS NULL OR @KullaniciId IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.Hasta WHERE HastaId = @HastaId)
        RETURN NULL;

    DECLARE @RolKod VARCHAR(20);
    SELECT @RolKod = r.Kod
    FROM dbo.Kullanici u
    JOIN dbo.Rol r ON r.RolId = u.RolId
    WHERE u.KullaniciId = @KullaniciId AND u.AktifMi = 1;

    IF @RolKod IS NULL RETURN NULL;
    IF @RolKod = 'ADMIN' RETURN 'ADMIN';
    IF EXISTS (SELECT 1 FROM dbo.Hasta h WHERE h.HastaId = @HastaId AND h.KullaniciId = @KullaniciId) RETURN 'HASTA';
    IF EXISTS (SELECT 1 FROM dbo.HastaYakin y
               WHERE y.HastaId = @HastaId AND y.YakinKullaniciId = @KullaniciId AND y.OnayYetkisiVarMi = 1) RETURN 'YAKIN';
    IF EXISTS (SELECT 1 FROM dbo.Recete rc
               JOIN dbo.Doktor d ON d.DoktorId = rc.DoktorId
               WHERE rc.HastaId = @HastaId AND d.KullaniciId = @KullaniciId) RETURN 'DOKTOR';
    RETURN NULL;
END;
GO

CREATE OR ALTER VIEW dbo.vw_Randevular
AS
SELECT
    CAST(NULL AS INT) AS RandevuId,
    CONCAT(N'KONTROL-', r.ReceteId) AS RandevuAnahtari,
    CAST('KONTROL' AS VARCHAR(10)) AS Tur,
    r.ReceteId,
    r.ReceteNo,
    r.HastaId,
    h.Ad + N' ' + h.Soyad AS HastaAdSoyad,
    r.DoktorId,
    CASE WHEN dr.DoktorId IS NULL THEN NULL ELSE dr.Ad + N' ' + dr.Soyad END AS DoktorAdSoyad,
    dr.Brans,
    dr.Kurum,
    r.KontrolTarihi AS Tarih,
    CAST(NULL AS TIME(0)) AS Saat,
    DATEDIFF(DAY, CAST(SYSDATETIME() AS DATE), r.KontrolTarihi) AS KalanGun,
    CAST(CASE WHEN r.KontrolTarihi < CAST(SYSDATETIME() AS DATE) THEN 'GECTI'
              WHEN DATEDIFF(DAY, CAST(SYSDATETIME() AS DATE), r.KontrolTarihi) <= 7 THEN 'YAKLASIYOR'
              ELSE 'PLANLANDI' END AS VARCHAR(12)) AS Durum,
    r.RaporluMu,
    r.Notlar,
    CAST('RECETE' AS VARCHAR(10)) AS Kaynak,
    CAST(NULL AS INT) AS KaydedenKullaniciId,
    CAST(0 AS BIT) AS IptalEdilebilir
FROM dbo.Recete r
JOIN dbo.Hasta h ON h.HastaId = r.HastaId
LEFT JOIN dbo.Doktor dr ON dr.DoktorId = r.DoktorId
WHERE r.KontrolTarihi IS NOT NULL

UNION ALL

SELECT
    a.RandevuId,
    CONCAT(N'RANDEVU-', a.RandevuId) AS RandevuAnahtari,
    CAST('RANDEVU' AS VARCHAR(10)) AS Tur,
    a.ReceteId,
    rc.ReceteNo,
    a.HastaId,
    h.Ad + N' ' + h.Soyad AS HastaAdSoyad,
    a.DoktorId,
    COALESCE(CASE WHEN dr.DoktorId IS NULL THEN NULL ELSE dr.Ad + N' ' + dr.Soyad END, a.DoktorAdSoyad) AS DoktorAdSoyad,
    a.Brans,
    a.Hastane AS Kurum,
    a.Tarih,
    a.Saat,
    DATEDIFF(DAY, CAST(SYSDATETIME() AS DATE), a.Tarih) AS KalanGun,
    CAST(CASE WHEN a.Durum IN ('IPTAL', 'TAMAMLANDI') THEN a.Durum
              WHEN a.Tarih < CAST(SYSDATETIME() AS DATE) THEN 'GECTI'
              WHEN DATEDIFF(DAY, CAST(SYSDATETIME() AS DATE), a.Tarih) <= 7 THEN 'YAKLASIYOR'
              ELSE 'PLANLANDI' END AS VARCHAR(12)) AS Durum,
    rc.RaporluMu,
    a.Notlar,
    a.Kaynak,
    a.KaydedenKullaniciId,
    CAST(CASE WHEN a.Durum = 'PLANLANDI' AND a.Tarih >= CAST(SYSDATETIME() AS DATE) THEN 1 ELSE 0 END AS BIT) AS IptalEdilebilir
FROM dbo.Randevu a
JOIN dbo.Hasta h ON h.HastaId = a.HastaId
LEFT JOIN dbo.Recete rc ON rc.ReceteId = a.ReceteId
LEFT JOIN dbo.Doktor dr ON dr.DoktorId = a.DoktorId;
GO

CREATE OR ALTER PROCEDURE dbo.sp_RandevuEkle
    @HastaId       INT,
    @KullaniciId   INT,
    @Tarih         DATE,
    @Saat          TIME(0),
    @Hastane       NVARCHAR(120),
    @Brans         NVARCHAR(80),
    @DoktorId      INT = NULL,
    @DoktorAdSoyad NVARCHAR(130) = NULL,
    @ReceteId      INT = NULL,
    @Notlar        NVARCHAR(500) = NULL,
    @RandevuId     INT = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    SET @RandevuId = NULL;

    DECLARE @Bugun DATE = CAST(SYSDATETIME() AS DATE);
    DECLARE @Kaynak VARCHAR(10);

    IF @HastaId IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.Hasta WHERE HastaId = @HastaId)
        THROW 50070, N'Hasta bulunamadı.', 1;

    SET @Kaynak = dbo.fn_RandevuYazmaKaynagi(@HastaId, @KullaniciId);
    IF @Kaynak IS NULL
        THROW 50071, N'Bu hasta için randevu kaydetme yetkiniz yok.', 1;

    IF @Tarih IS NULL OR @Tarih < @Bugun OR @Tarih > DATEADD(YEAR, 1, @Bugun)
        THROW 50072, N'Randevu tarihi bugün ile 1 yıl sonrası arasında olmalıdır.', 1;
    IF @Saat IS NULL
        THROW 50072, N'Randevu saati zorunludur.', 1;
    IF @Tarih = @Bugun AND @Saat < CAST(SYSDATETIME() AS TIME(0))
        THROW 50072, N'Bugünkü randevunun saati geçmiş olamaz.', 1;

    SET @Hastane = NULLIF(LTRIM(RTRIM(@Hastane)), N'');
    SET @Brans = NULLIF(LTRIM(RTRIM(@Brans)), N'');
    SET @DoktorAdSoyad = NULLIF(LTRIM(RTRIM(@DoktorAdSoyad)), N'');
    SET @Notlar = NULLIF(LTRIM(RTRIM(@Notlar)), N'');

    IF @Hastane IS NULL THROW 50072, N'Hastane zorunludur.', 1;
    IF @Brans IS NULL THROW 50072, N'Branş zorunludur.', 1;

    IF @DoktorId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.Doktor WHERE DoktorId = @DoktorId)
        THROW 50070, N'Doktor bulunamadı.', 1;

    IF @ReceteId IS NOT NULL
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM dbo.Recete WHERE ReceteId = @ReceteId)
            THROW 50070, N'Reçete bulunamadı.', 1;
        IF NOT EXISTS (SELECT 1 FROM dbo.Recete WHERE ReceteId = @ReceteId AND HastaId = @HastaId)
            THROW 50072, N'Reçete bu hastaya ait değil.', 1;
    END

    IF EXISTS (SELECT 1 FROM dbo.Randevu
               WHERE HastaId = @HastaId AND Tarih = @Tarih AND Saat = @Saat AND Durum = 'PLANLANDI')
        THROW 50073, N'Bu hastanın aynı tarih ve saatte planlanmış bir randevusu zaten var.', 1;

    BEGIN TRY
        INSERT INTO dbo.Randevu
            (HastaId, ReceteId, DoktorId, DoktorAdSoyad, Tarih, Saat, Hastane, Brans,
             Durum, Kaynak, KaydedenKullaniciId, Notlar)
        VALUES
            (@HastaId, @ReceteId, @DoktorId, @DoktorAdSoyad, @Tarih, @Saat, @Hastane, @Brans,
             'PLANLANDI', @Kaynak, @KullaniciId, @Notlar);

        SET @RandevuId = CAST(SCOPE_IDENTITY() AS INT);
    END TRY
    BEGIN CATCH
        IF ERROR_NUMBER() IN (2601, 2627)
            THROW 50073, N'Bu hastanın aynı tarih ve saatte planlanmış bir randevusu zaten var.', 1;
        THROW;
    END CATCH

    SELECT RandevuId, RandevuAnahtari, Tur, ReceteId, ReceteNo, HastaId, HastaAdSoyad,
           DoktorId, DoktorAdSoyad, Brans, Kurum,
           CONVERT(VARCHAR(10), Tarih, 23) AS Tarih,
           CONVERT(VARCHAR(5), Saat, 108) AS Saat,
           KalanGun, Durum, RaporluMu, Notlar, Kaynak, KaydedenKullaniciId, IptalEdilebilir
    FROM dbo.vw_Randevular
    WHERE RandevuId = @RandevuId;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_RandevuIptal
    @RandevuId   INT,
    @KullaniciId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @HastaId INT, @Durum VARCHAR(12), @Tarih DATE;

    SELECT @HastaId = HastaId, @Durum = Durum, @Tarih = Tarih
    FROM dbo.Randevu
    WHERE RandevuId = @RandevuId;

    IF @HastaId IS NULL
        THROW 50070, N'Randevu bulunamadı.', 1;
    IF dbo.fn_RandevuYazmaKaynagi(@HastaId, @KullaniciId) IS NULL
        THROW 50071, N'Bu randevuyu iptal etme yetkiniz yok.', 1;
    IF @Durum = 'IPTAL'
        THROW 50073, N'Randevu zaten iptal edilmiş.', 1;
    IF @Durum = 'TAMAMLANDI'
        THROW 50073, N'Tamamlanmış randevu iptal edilemez.', 1;
    IF @Tarih < CAST(SYSDATETIME() AS DATE)
        THROW 50073, N'Geçmiş randevu iptal edilemez.', 1;

    UPDATE dbo.Randevu
    SET Durum = 'IPTAL',
        IptalZamani = SYSDATETIME(),
        IptalEdenKullaniciId = @KullaniciId
    WHERE RandevuId = @RandevuId AND Durum = 'PLANLANDI';

    IF @@ROWCOUNT = 0
        THROW 50073, N'Randevunun durumu değiştiği için iptal edilemedi.', 1;

    SELECT RandevuId, RandevuAnahtari, Tur, ReceteId, ReceteNo, HastaId, HastaAdSoyad,
           DoktorId, DoktorAdSoyad, Brans, Kurum,
           CONVERT(VARCHAR(10), Tarih, 23) AS Tarih,
           CONVERT(VARCHAR(5), Saat, 108) AS Saat,
           KalanGun, Durum, RaporluMu, Notlar, Kaynak, KaydedenKullaniciId, IptalEdilebilir
    FROM dbo.vw_Randevular
    WHERE RandevuId = @RandevuId;
END;
GO

/* Sunum için örnek randevu: Ayşe, MHRS'den alınmış randevu gibi. Tekrar çalıştırmada çoğalmaz. */
IF EXISTS (SELECT 1 FROM dbo.Hasta WHERE HastaId = 1)
   AND NOT EXISTS (SELECT 1 FROM dbo.Randevu WHERE HastaId = 1 AND Kaynak = 'ORNEK' AND Notlar = N'MHRS üzerinden alınan örnek randevu')
BEGIN
    DECLARE @OrnekTarih DATE = DATEADD(DAY, 10, CAST(SYSDATETIME() AS DATE));
    IF NOT EXISTS (SELECT 1 FROM dbo.Randevu WHERE HastaId = 1 AND Tarih = @OrnekTarih AND Saat = '10:30' AND Durum = 'PLANLANDI')
        INSERT INTO dbo.Randevu
            (HastaId, ReceteId, DoktorId, Tarih, Saat, Hastane, Brans, Durum, Kaynak, KaydedenKullaniciId, Notlar)
        VALUES
            (1, CASE WHEN EXISTS (SELECT 1 FROM dbo.Recete WHERE ReceteId = 1 AND HastaId = 1) THEN 1 END,
             CASE WHEN EXISTS (SELECT 1 FROM dbo.Doktor WHERE DoktorId = 1) THEN 1 END,
             @OrnekTarih, '10:30', N'Kadıköy Devlet Hastanesi', N'İç Hastalıkları',
             'PLANLANDI', 'ORNEK', CASE WHEN EXISTS (SELECT 1 FROM dbo.Kullanici WHERE KullaniciId = 2) THEN 2 END,
             N'MHRS üzerinden alınan örnek randevu');
END
GO

PRINT N'15_randevu_tablosu.sql: randevu tablosu, kayıt/iptal yordamları ve randevu görünümü hazır.';
GO
