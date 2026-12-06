/* =====================================================================
   e-İlaç | 10 - TİTCK SKRS ilaç kataloğu aktarımı (şema genişletme + upsert yordamı)
   Kaynak : scripts/sgk_ilac.xlsx  ->  scripts/import_titck_ilac.py

   Bu dosya İDEMPOTENTTİR: mevcut veritabanında tekrar çalıştırılabilir, veri silmez.
     - dbo.Ilac            : Uretici genişletilir; ATC, açıklama, liste tarihleri, temel ilaç
                             bayrakları ve son değişiklik zamanı sütunları eklenir.
     - dbo.TitckIlacStaging: Excel satırlarının geçici yükleme alanı (her aktarımda boşaltılır).
     - dbo.TitckIlacAktarimLog: her aktarımın özeti (denetim izi).
     - dbo.sp_TitckIlacAktar: staging -> EtkenMadde + Ilac upsert'i (Barkod tekil anahtar).
   Ilac.Ad (160) ve dw.DimIlac / 05_sakli_yordamlar.sql değiştirilmez; daha uzun adlar ETL'de
   160 karaktere kısaltılır.

   Çalıştırma: import_titck_ilac.py bu dosyayı kendisi uygular (USE satırı atlanır, bağlantıdaki
   veritabanı kullanılır). Elle: sqlcmd -S <sunucu> -d EIlacDB -I -i database\10_titck_ilac_katalogu.sql
   ===================================================================== */
USE EIlacDB;
GO

/* ---------- 1) dbo.Ilac genişletme ---------- */
-- Firma adları 120 karakteri aşabiliyor (en uzunu 143). NVARCHAR(200) = 400 bayt.
IF COL_LENGTH('dbo.Ilac', 'Uretici') < 400
    ALTER TABLE dbo.Ilac ALTER COLUMN Uretici NVARCHAR(200) NULL;
GO

IF COL_LENGTH('dbo.Ilac', 'AtcKodu') IS NULL
    ALTER TABLE dbo.Ilac ADD AtcKodu VARCHAR(10) NULL;
IF COL_LENGTH('dbo.Ilac', 'Aciklama') IS NULL
    ALTER TABLE dbo.Ilac ADD Aciklama NVARCHAR(200) NULL;
IF COL_LENGTH('dbo.Ilac', 'AktifListeTarihi') IS NULL
    ALTER TABLE dbo.Ilac ADD AktifListeTarihi DATE NULL;
IF COL_LENGTH('dbo.Ilac', 'PasifListeTarihi') IS NULL
    ALTER TABLE dbo.Ilac ADD PasifListeTarihi DATE NULL;
IF COL_LENGTH('dbo.Ilac', 'TemelIlacDurumu') IS NULL
    ALTER TABLE dbo.Ilac ADD TemelIlacDurumu TINYINT NULL;
IF COL_LENGTH('dbo.Ilac', 'CocukTemelIlacDurumu') IS NULL
    ALTER TABLE dbo.Ilac ADD CocukTemelIlacDurumu TINYINT NULL;
IF COL_LENGTH('dbo.Ilac', 'YenidoganTemelIlacDurumu') IS NULL
    ALTER TABLE dbo.Ilac ADD YenidoganTemelIlacDurumu TINYINT NULL;
IF COL_LENGTH('dbo.Ilac', 'TitckGuncellemeZamani') IS NULL
    ALTER TABLE dbo.Ilac ADD TitckGuncellemeZamani DATETIME2(0) NULL;
GO

-- Yeni sütunlara bağlı constraint / indeks, sütunlar oluştuktan sonraki batch'te tanımlanır.
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Ilac_AtcKodu' AND parent_object_id = OBJECT_ID('dbo.Ilac'))
    ALTER TABLE dbo.Ilac ADD CONSTRAINT CK_Ilac_AtcKodu CHECK (AtcKodu IS NULL OR AtcKodu NOT LIKE '%[^A-Z0-9]%');
GO

-- ATC koduna göre aktif ilaç arama (muadil / sınıf listeleme)
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Ilac_AtcKodu' AND object_id = OBJECT_ID('dbo.Ilac'))
    CREATE NONCLUSTERED INDEX IX_Ilac_AtcKodu ON dbo.Ilac (AtcKodu) INCLUDE (Ad, Barkod) WHERE AktifMi = 1;
GO

/* ---------- 2) Geçici yükleme (staging) ve aktarım günlüğü ---------- */
IF OBJECT_ID('dbo.TitckIlacStaging', 'U') IS NULL
CREATE TABLE dbo.TitckIlacStaging (
    Barkod                   VARCHAR(14)   NOT NULL CONSTRAINT PK_TitckIlacStaging PRIMARY KEY,
    IlacAd                   NVARCHAR(160) NOT NULL,
    AtcKodu                  VARCHAR(10)   NULL,
    AtcAdi                   NVARCHAR(120) NULL,
    FirmaAdi                 NVARCHAR(200) NULL,
    ReceteTuru               VARCHAR(10)   NOT NULL,
    AktifMi                  BIT           NOT NULL,
    Form                     VARCHAR(20)   NOT NULL,
    Doz                      NVARCHAR(40)  NULL,
    Aciklama                 NVARCHAR(200) NULL,
    AktifListeTarihi         DATE          NULL,
    PasifListeTarihi         DATE          NULL,
    TemelIlacDurumu          TINYINT       NULL,
    CocukTemelIlacDurumu     TINYINT       NULL,
    YenidoganTemelIlacDurumu TINYINT       NULL
);
GO

IF OBJECT_ID('dbo.TitckIlacAktarimLog', 'U') IS NULL
CREATE TABLE dbo.TitckIlacAktarimLog (
    AktarimId        INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_TitckIlacAktarimLog PRIMARY KEY,
    DosyaAdi         NVARCHAR(260)  NULL,
    DosyaSha256      CHAR(64)       NULL,
    ListeBasligi     NVARCHAR(300)  NULL,
    OkunanSatir      INT            NULL,
    ReddedilenSatir  INT            NOT NULL CONSTRAINT DF_TitckIlacAktarimLog_Reddedilen DEFAULT (0),
    YuklenenKayit    INT            NOT NULL,
    YeniEtkenMadde   INT            NOT NULL,
    Eklenen          INT            NOT NULL,
    Guncellenen      INT            NOT NULL,
    Degismeyen       INT            NOT NULL,
    AktarimZamani    DATETIME2(0)   NOT NULL CONSTRAINT DF_TitckIlacAktarimLog_Zaman DEFAULT (SYSDATETIME())
);
GO

/* ---------- 3) Upsert yordamı ----------
   Çağıran, dbo.TitckIlacStaging'i doldurmuş olmalıdır (import_titck_ilac.py yapar).
   Barkod tekil anahtardır; aynı staging ile tekrar çalıştırmak 0 ekleme / 0 güncelleme üretir.
   Kuralları:
     - Ilac satırı silinmez; Excel'de olmayan ilaçlara dokunulmaz.
     - Form 'DIGER' (türetilemedi) ve Doz / Uretici / AtcKodu / liste tarihleri / temel ilaç
       bayrakları kaynakta boşsa mevcut değer korunur (pasif sekmede bu alanlar yoktur).
     - Yalnızca değeri gerçekten değişen satırlar güncellenir (TitckGuncellemeZamani).
     - Etken madde: ATC Adı ile eşleşir (UQ_EtkenMadde_Ad), yoksa eklenir; etken maddede kod
       boşsa en sık görülen ATC kodu yazılır. ATC adı yoksa 'Belirtilmemiş' etken maddesi kullanılır. */
CREATE OR ALTER PROCEDURE dbo.sp_TitckIlacAktar
    @DosyaAdi        NVARCHAR(260) = NULL,
    @DosyaSha256     CHAR(64)      = NULL,
    @ListeBasligi    NVARCHAR(300) = NULL,
    @OkunanSatir     INT           = NULL,
    @ReddedilenSatir INT           = 0,
    @YeniEtkenMadde  INT           = NULL OUTPUT,
    @Eklenen         INT           = NULL OUTPUT,
    @Guncellenen     INT           = NULL OUTPUT,
    @Degismeyen      INT           = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @Toplam INT = (SELECT COUNT(*) FROM dbo.TitckIlacStaging);
    IF @Toplam = 0 THROW 50050, N'dbo.TitckIlacStaging boş; önce Excel verisi yüklenmeli.', 1;

    DECLARE @Belirsiz NVARCHAR(120) = N'Belirtilmemiş';
    DECLARE @Simdi    DATETIME2(0)  = SYSDATETIME();
    DECLARE @KendiTx  BIT = CASE WHEN @@TRANCOUNT = 0 THEN 1 ELSE 0 END;

    BEGIN TRY
        IF @KendiTx = 1 BEGIN TRANSACTION;

        /* 1) Etken maddeler: ATC adı başına tek satır, kod = en sık görülen ATC kodu. */
        ;WITH Sayim AS (
            SELECT ISNULL(s.AtcAdi, @Belirsiz) AS EtkenAd, s.AtcKodu, COUNT(*) AS Adet
            FROM dbo.TitckIlacStaging s
            GROUP BY ISNULL(s.AtcAdi, @Belirsiz), s.AtcKodu
        ), Sirali AS (
            SELECT EtkenAd, AtcKodu,
                   ROW_NUMBER() OVER (PARTITION BY EtkenAd
                                      ORDER BY CASE WHEN AtcKodu IS NULL THEN 1 ELSE 0 END, Adet DESC, AtcKodu) AS Sira
            FROM Sayim
        )
        SELECT EtkenAd, AtcKodu INTO #Etken FROM Sirali WHERE Sira = 1;

        INSERT INTO dbo.EtkenMadde (Ad, AtcKodu)
        SELECT k.EtkenAd, k.AtcKodu
        FROM #Etken k
        WHERE NOT EXISTS (SELECT 1 FROM dbo.EtkenMadde e WHERE e.Ad = k.EtkenAd);
        SET @YeniEtkenMadde = @@ROWCOUNT;

        UPDATE e SET AtcKodu = k.AtcKodu
        FROM dbo.EtkenMadde e
        JOIN #Etken k ON e.Ad = k.EtkenAd
        WHERE e.AtcKodu IS NULL AND k.AtcKodu IS NOT NULL;

        /* 2) Staging satırlarına etken madde kimliğini bağla. */
        SELECT s.Barkod, s.IlacAd, e.EtkenMaddeId, s.AtcKodu, s.FirmaAdi, s.ReceteTuru, s.AktifMi, s.Form, s.Doz,
               s.Aciklama, s.AktifListeTarihi, s.PasifListeTarihi,
               s.TemelIlacDurumu, s.CocukTemelIlacDurumu, s.YenidoganTemelIlacDurumu
        INTO #Kaynak
        FROM dbo.TitckIlacStaging s
        JOIN dbo.EtkenMadde e ON e.Ad = ISNULL(s.AtcAdi, @Belirsiz);

        /* 3) Mevcut ilaçlar: yalnızca değişen satırlar güncellenir. */
        UPDATE t SET
            Ad = s.IlacAd, EtkenMaddeId = s.EtkenMaddeId, Form = n.Form, Doz = n.Doz, Uretici = n.Uretici,
            ReceteTuru = s.ReceteTuru, AktifMi = s.AktifMi, AtcKodu = n.AtcKodu, Aciklama = s.Aciklama,
            AktifListeTarihi = n.AktifListeTarihi, PasifListeTarihi = n.PasifListeTarihi,
            TemelIlacDurumu = n.TemelIlacDurumu, CocukTemelIlacDurumu = n.CocukTemelIlacDurumu,
            YenidoganTemelIlacDurumu = n.YenidoganTemelIlacDurumu, TitckGuncellemeZamani = @Simdi
        FROM dbo.Ilac t
        JOIN #Kaynak s ON s.Barkod = t.Barkod
        CROSS APPLY (SELECT
            CASE WHEN s.Form = 'DIGER' THEN t.Form ELSE s.Form END AS Form,
            ISNULL(s.Doz, t.Doz)                                   AS Doz,
            ISNULL(s.FirmaAdi, t.Uretici)                          AS Uretici,
            ISNULL(s.AtcKodu, t.AtcKodu)                           AS AtcKodu,
            ISNULL(s.AktifListeTarihi, t.AktifListeTarihi)         AS AktifListeTarihi,
            ISNULL(s.PasifListeTarihi, t.PasifListeTarihi)         AS PasifListeTarihi,
            ISNULL(s.TemelIlacDurumu, t.TemelIlacDurumu)           AS TemelIlacDurumu,
            ISNULL(s.CocukTemelIlacDurumu, t.CocukTemelIlacDurumu) AS CocukTemelIlacDurumu,
            ISNULL(s.YenidoganTemelIlacDurumu, t.YenidoganTemelIlacDurumu) AS YenidoganTemelIlacDurumu) n
        WHERE EXISTS (
            SELECT t.Ad, t.EtkenMaddeId, t.Form, t.Doz, t.Uretici, t.ReceteTuru, t.AktifMi, t.AtcKodu, t.Aciklama,
                   t.AktifListeTarihi, t.PasifListeTarihi, t.TemelIlacDurumu, t.CocukTemelIlacDurumu, t.YenidoganTemelIlacDurumu
            EXCEPT
            SELECT s.IlacAd, s.EtkenMaddeId, n.Form, n.Doz, n.Uretici, s.ReceteTuru, s.AktifMi, n.AtcKodu, s.Aciklama,
                   n.AktifListeTarihi, n.PasifListeTarihi, n.TemelIlacDurumu, n.CocukTemelIlacDurumu, n.YenidoganTemelIlacDurumu);
        SET @Guncellenen = @@ROWCOUNT;

        /* 4) Yeni ilaçlar. */
        INSERT INTO dbo.Ilac (Barkod, Ad, EtkenMaddeId, Form, Doz, Uretici, ReceteTuru, AktifMi, AtcKodu, Aciklama,
                              AktifListeTarihi, PasifListeTarihi, TemelIlacDurumu, CocukTemelIlacDurumu,
                              YenidoganTemelIlacDurumu, TitckGuncellemeZamani)
        SELECT s.Barkod, s.IlacAd, s.EtkenMaddeId, s.Form, s.Doz, s.FirmaAdi, s.ReceteTuru, s.AktifMi, s.AtcKodu, s.Aciklama,
               s.AktifListeTarihi, s.PasifListeTarihi, s.TemelIlacDurumu, s.CocukTemelIlacDurumu,
               s.YenidoganTemelIlacDurumu, @Simdi
        FROM #Kaynak s
        WHERE NOT EXISTS (SELECT 1 FROM dbo.Ilac t WHERE t.Barkod = s.Barkod);
        SET @Eklenen = @@ROWCOUNT;

        SET @Degismeyen = @Toplam - @Eklenen - @Guncellenen;

        INSERT INTO dbo.TitckIlacAktarimLog (DosyaAdi, DosyaSha256, ListeBasligi, OkunanSatir, ReddedilenSatir,
                                             YuklenenKayit, YeniEtkenMadde, Eklenen, Guncellenen, Degismeyen)
        VALUES (@DosyaAdi, @DosyaSha256, @ListeBasligi, @OkunanSatir, ISNULL(@ReddedilenSatir, 0),
                @Toplam, @YeniEtkenMadde, @Eklenen, @Guncellenen, @Degismeyen);

        DROP TABLE #Etken;
        DROP TABLE #Kaynak;

        IF @KendiTx = 1 COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @KendiTx = 1 AND @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO
