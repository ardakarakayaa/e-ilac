/* =====================================================================
   e-İlaç | 06 - Veri ambarı (dw şeması, yıldız şema), ETL ve OLAP metrikleri
   Boyutlar : DimTarih, DimHasta (kimliksiz), DimIlac, DimBolge
   Olgular  : FactDozUyum, FactAsiTakip, FactIlacTalep, FactVitalOlcum
   ETL      : dw.sp_EtlCalistir (boyutlar MERGE/SCD-1, olgular tarih aralığında yeniden yüklenir)
   OLAP     : dw.vw_AylikKpi, dw.vw_TedaviUyumKupu (ROLLUP), dw.vw_TalepBolgeKupu (CUBE), dw.vw_KpiPanosu
   ===================================================================== */
USE EIlacDB;
GO

CREATE TABLE dw.DimTarih (
    TarihKey      INT          NOT NULL CONSTRAINT PK_DimTarih PRIMARY KEY,   -- yyyymmdd
    Tarih         DATE         NOT NULL CONSTRAINT UQ_DimTarih_Tarih UNIQUE,
    Yil           SMALLINT     NOT NULL,
    Ceyrek        TINYINT      NOT NULL,
    Ay            TINYINT      NOT NULL,
    AyAdi         NVARCHAR(10) NOT NULL,
    Gun           TINYINT      NOT NULL,
    HaftaninGunu  TINYINT      NOT NULL,   -- 1 = Pazartesi
    HaftaSonuMu   BIT          NOT NULL
);

CREATE TABLE dw.DimHasta (
    HastaKey   INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_DimHasta PRIMARY KEY,
    HastaId    INT          NOT NULL CONSTRAINT UQ_DimHasta_HastaId UNIQUE,
    YasGrubu   VARCHAR(10)  NOT NULL,
    Cinsiyet   CHAR(1)      NOT NULL,
    OnayModu   VARCHAR(15)  NOT NULL,
    GuncellemeZamani DATETIME2(0) NOT NULL CONSTRAINT DF_DimHasta_Guncelleme DEFAULT (SYSDATETIME())
);

CREATE TABLE dw.DimIlac (
    IlacKey     INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_DimIlac PRIMARY KEY,
    IlacId      INT           NOT NULL CONSTRAINT UQ_DimIlac_IlacId UNIQUE,
    IlacAd      NVARCHAR(160) NOT NULL,
    EtkenMadde  NVARCHAR(120) NOT NULL,
    Form        VARCHAR(20)   NOT NULL,
    ReceteTuru  VARCHAR(10)   NOT NULL
);

CREATE TABLE dw.DimBolge (
    BolgeKey  INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_DimBolge PRIMARY KEY,
    Il        NVARCHAR(40) NOT NULL,
    Ilce      NVARCHAR(60) NOT NULL,
    CONSTRAINT UQ_DimBolge UNIQUE (Il, Ilce)
);

CREATE TABLE dw.FactDozUyum (
    TarihKey         INT NOT NULL CONSTRAINT FK_FactDozUyum_Tarih REFERENCES dw.DimTarih(TarihKey),
    HastaKey         INT NOT NULL CONSTRAINT FK_FactDozUyum_Hasta REFERENCES dw.DimHasta(HastaKey),
    IlacKey          INT NOT NULL CONSTRAINT FK_FactDozUyum_Ilac  REFERENCES dw.DimIlac(IlacKey),
    PlanlananDoz     INT NOT NULL,
    ZamanindaAlinan  INT NOT NULL,
    GecAlinan        INT NOT NULL,
    Kacirilan        INT NOT NULL,
    ToplamGecikmeDk  INT NOT NULL,
    CONSTRAINT PK_FactDozUyum PRIMARY KEY (TarihKey, HastaKey, IlacKey),
    CONSTRAINT CK_FactDozUyum CHECK (ZamanindaAlinan + GecAlinan + Kacirilan <= PlanlananDoz)
);

CREATE TABLE dw.FactAsiTakip (
    TarihKey            INT NOT NULL CONSTRAINT FK_FactAsiTakip_Tarih REFERENCES dw.DimTarih(TarihKey),
    HastaKey            INT NOT NULL CONSTRAINT FK_FactAsiTakip_Hasta REFERENCES dw.DimHasta(HastaKey),
    PlanlananAsi        INT NOT NULL,
    UygulananAsi        INT NOT NULL,
    ZamanindaUygulanan  INT NOT NULL,
    GecikenAsi          INT NOT NULL,
    CONSTRAINT PK_FactAsiTakip PRIMARY KEY (TarihKey, HastaKey)
);

CREATE TABLE dw.FactIlacTalep (
    TarihKey             INT NOT NULL CONSTRAINT FK_FactIlacTalep_Tarih REFERENCES dw.DimTarih(TarihKey),
    IlacKey              INT NOT NULL CONSTRAINT FK_FactIlacTalep_Ilac  REFERENCES dw.DimIlac(IlacKey),
    BolgeKey             INT NOT NULL CONSTRAINT FK_FactIlacTalep_Bolge REFERENCES dw.DimBolge(BolgeKey),
    TalepSayisi          INT NOT NULL,
    KarsilanmayanSayisi  INT NOT NULL,
    CONSTRAINT PK_FactIlacTalep PRIMARY KEY (TarihKey, IlacKey, BolgeKey)
);

CREATE TABLE dw.FactVitalOlcum (
    TarihKey       INT          NOT NULL CONSTRAINT FK_FactVital_Tarih REFERENCES dw.DimTarih(TarihKey),
    HastaKey       INT          NOT NULL CONSTRAINT FK_FactVital_Hasta REFERENCES dw.DimHasta(HastaKey),
    VitalKod       VARCHAR(20)  NOT NULL,
    OlcumSayisi    INT          NOT NULL,
    KritikSayisi   INT          NOT NULL,
    OrtalamaDeger  DECIMAL(7,2) NOT NULL,
    CONSTRAINT PK_FactVitalOlcum PRIMARY KEY (TarihKey, HastaKey, VitalKod)
);

CREATE TABLE dw.EtlCalismaLog (
    CalismaId     INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_EtlCalismaLog PRIMARY KEY,
    Baslangic     DATE          NOT NULL,
    Bitis         DATE          NOT NULL,
    BaslamaZamani DATETIME2(0)  NOT NULL CONSTRAINT DF_EtlLog_Baslama DEFAULT (SYSDATETIME()),
    BitisZamani   DATETIME2(0)  NULL,
    Durum         VARCHAR(10)   NOT NULL CONSTRAINT DF_EtlLog_Durum DEFAULT ('CALISIYOR'),
    YuklenenSatir INT           NULL,
    HataMesaji    NVARCHAR(2000) NULL,
    CONSTRAINT CK_EtlLog_Durum CHECK (Durum IN ('CALISIYOR','BASARILI','HATALI'))
);
GO

CREATE NONCLUSTERED INDEX IX_FactDozUyum_Hasta ON dw.FactDozUyum (HastaKey, TarihKey) INCLUDE (PlanlananDoz, ZamanindaAlinan, GecAlinan, Kacirilan);
CREATE NONCLUSTERED INDEX IX_FactIlacTalep_Bolge ON dw.FactIlacTalep (BolgeKey, TarihKey) INCLUDE (TalepSayisi, KarsilanmayanSayisi);
GO

CREATE OR ALTER PROCEDURE dw.sp_DimTarihDoldur @Baslangic DATE, @Bitis DATE
AS
BEGIN
    SET NOCOUNT ON;
    ;WITH G AS (
        SELECT TOP (DATEDIFF(DAY, @Baslangic, @Bitis) + 1)
               DATEADD(DAY, ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) - 1, @Baslangic) AS Tarih
        FROM sys.all_objects a CROSS JOIN sys.all_objects b
    )
    INSERT INTO dw.DimTarih (TarihKey, Tarih, Yil, Ceyrek, Ay, AyAdi, Gun, HaftaninGunu, HaftaSonuMu)
    SELECT CONVERT(INT, FORMAT(Tarih, 'yyyyMMdd')), Tarih, YEAR(Tarih), DATEPART(QUARTER, Tarih), MONTH(Tarih),
           FORMAT(Tarih, 'MMMM', 'tr-TR'), DAY(Tarih),
           (DATEDIFF(DAY, '19000101', Tarih) % 7) + 1,
           CASE WHEN (DATEDIFF(DAY, '19000101', Tarih) % 7) >= 5 THEN 1 ELSE 0 END
    FROM G
    WHERE NOT EXISTS (SELECT 1 FROM dw.DimTarih d WHERE d.Tarih = G.Tarih);
END;
GO

CREATE OR ALTER PROCEDURE dw.sp_EtlCalistir
    @Baslangic DATE = NULL,
    @Bitis     DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SET @Bitis = ISNULL(@Bitis, CAST(SYSDATETIME() AS DATE));
    SET @Baslangic = ISNULL(@Baslangic, DATEADD(DAY, -90, @Bitis));
    IF @Bitis < @Baslangic THROW 50100, N'ETL bitiş tarihi başlangıçtan önce olamaz.', 1;

    DECLARE @CalismaId INT, @Satir INT = 0,
            @BasZ DATETIME2(0) = CAST(@Baslangic AS DATETIME2(0)),
            @BitZ DATETIME2(0) = DATEADD(DAY, 1, CAST(@Bitis AS DATETIME2(0))),
            @Simdi DATETIME2(0) = SYSDATETIME();

    INSERT INTO dw.EtlCalismaLog (Baslangic, Bitis) VALUES (@Baslangic, @Bitis);
    SET @CalismaId = SCOPE_IDENTITY();

    BEGIN TRY
        BEGIN TRANSACTION;

        /* EXTRACT + TRANSFORM: boyutlar (SCD Tip-1) */
        EXEC dw.sp_DimTarihDoldur @Baslangic, @Bitis;

        MERGE dw.DimHasta AS h
        USING (SELECT HastaId, YasGrubu, Cinsiyet, OnayModu FROM dbo.vw_HastaDemografi) AS s
        ON h.HastaId = s.HastaId
        WHEN MATCHED AND (h.YasGrubu <> s.YasGrubu OR h.Cinsiyet <> s.Cinsiyet OR h.OnayModu <> s.OnayModu)
            THEN UPDATE SET YasGrubu = s.YasGrubu, Cinsiyet = s.Cinsiyet, OnayModu = s.OnayModu, GuncellemeZamani = @Simdi
        WHEN NOT MATCHED THEN INSERT (HastaId, YasGrubu, Cinsiyet, OnayModu) VALUES (s.HastaId, s.YasGrubu, s.Cinsiyet, s.OnayModu);

        MERGE dw.DimIlac AS d
        USING (SELECT i.IlacId, i.Ad, e.Ad AS EtkenMadde, i.Form, i.ReceteTuru
               FROM dbo.Ilac i JOIN dbo.EtkenMadde e ON e.EtkenMaddeId = i.EtkenMaddeId) AS s
        ON d.IlacId = s.IlacId
        WHEN MATCHED AND (d.IlacAd <> s.Ad OR d.EtkenMadde <> s.EtkenMadde OR d.Form <> s.Form OR d.ReceteTuru <> s.ReceteTuru)
            THEN UPDATE SET IlacAd = s.Ad, EtkenMadde = s.EtkenMadde, Form = s.Form, ReceteTuru = s.ReceteTuru
        WHEN NOT MATCHED THEN INSERT (IlacId, IlacAd, EtkenMadde, Form, ReceteTuru) VALUES (s.IlacId, s.Ad, s.EtkenMadde, s.Form, s.ReceteTuru);

        INSERT INTO dw.DimBolge (Il, Ilce)
        SELECT DISTINCT t.Il, t.Ilce FROM dbo.IlacTalep t
        WHERE NOT EXISTS (SELECT 1 FROM dw.DimBolge b WHERE b.Il = t.Il AND b.Ilce = t.Ilce);

        /* LOAD: olgular, seçilen aralık için silinip yeniden yüklenir (idempotent) */
        DELETE FROM dw.FactDozUyum   WHERE TarihKey BETWEEN CONVERT(INT, FORMAT(@Baslangic,'yyyyMMdd')) AND CONVERT(INT, FORMAT(@Bitis,'yyyyMMdd'));
        DELETE FROM dw.FactIlacTalep WHERE TarihKey BETWEEN CONVERT(INT, FORMAT(@Baslangic,'yyyyMMdd')) AND CONVERT(INT, FORMAT(@Bitis,'yyyyMMdd'));
        DELETE FROM dw.FactVitalOlcum WHERE TarihKey BETWEEN CONVERT(INT, FORMAT(@Baslangic,'yyyyMMdd')) AND CONVERT(INT, FORMAT(@Bitis,'yyyyMMdd'));
        DELETE FROM dw.FactAsiTakip  WHERE TarihKey BETWEEN CONVERT(INT, FORMAT(@Baslangic,'yyyyMMdd')) AND CONVERT(INT, FORMAT(@Bitis,'yyyyMMdd'));

        INSERT INTO dw.FactDozUyum (TarihKey, HastaKey, IlacKey, PlanlananDoz, ZamanindaAlinan, GecAlinan, Kacirilan, ToplamGecikmeDk)
        SELECT CONVERT(INT, FORMAT(CAST(d.OrijinalZaman AS DATE), 'yyyyMMdd')), dh.HastaKey, di.IlacKey,
               COUNT(*),
               SUM(CASE WHEN d.Durum = 'ALINDI' THEN 1 ELSE 0 END),
               SUM(CASE WHEN d.Durum = 'GEC_ALINDI' THEN 1 ELSE 0 END),
               SUM(CASE WHEN d.Durum IN ('KACIRILDI','ATLANDI') THEN 1 ELSE 0 END),
               SUM(CASE WHEN d.GerceklesenZaman > d.OrijinalZaman THEN DATEDIFF(MINUTE, d.OrijinalZaman, d.GerceklesenZaman) ELSE 0 END)
        FROM dbo.DozPlani d
        JOIN dbo.ReceteKalem k ON k.ReceteKalemId = d.ReceteKalemId
        JOIN dbo.Recete r      ON r.ReceteId = k.ReceteId
        JOIN dw.DimHasta dh    ON dh.HastaId = r.HastaId
        JOIN dw.DimIlac di     ON di.IlacId = k.IlacId
        WHERE d.OrijinalZaman >= @BasZ AND d.OrijinalZaman < @BitZ AND d.OrijinalZaman <= @Simdi AND d.Durum <> 'IPTAL'
        GROUP BY CAST(d.OrijinalZaman AS DATE), dh.HastaKey, di.IlacKey;
        SET @Satir += @@ROWCOUNT;

        INSERT INTO dw.FactAsiTakip (TarihKey, HastaKey, PlanlananAsi, UygulananAsi, ZamanindaUygulanan, GecikenAsi)
        SELECT CONVERT(INT, FORMAT(a.PlanlananTarih, 'yyyyMMdd')), dh.HastaKey,
               COUNT(*),
               SUM(CASE WHEN a.Durum = 'UYGULANDI' THEN 1 ELSE 0 END),
               SUM(CASE WHEN a.Durum = 'UYGULANDI' AND a.UygulananTarih <= DATEADD(DAY, 7, a.PlanlananTarih) THEN 1 ELSE 0 END),
               SUM(CASE WHEN a.Durum IN ('GECIKTI') OR (a.Durum = 'PLANLANDI' AND a.PlanlananTarih < @Bitis) THEN 1 ELSE 0 END)
        FROM dbo.AsiKaydi a
        JOIN dw.DimHasta dh ON dh.HastaId = a.HastaId
        WHERE a.PlanlananTarih BETWEEN @Baslangic AND @Bitis
        GROUP BY a.PlanlananTarih, dh.HastaKey;
        SET @Satir += @@ROWCOUNT;

        INSERT INTO dw.FactIlacTalep (TarihKey, IlacKey, BolgeKey, TalepSayisi, KarsilanmayanSayisi)
        SELECT CONVERT(INT, FORMAT(CAST(t.TalepZamani AS DATE), 'yyyyMMdd')), di.IlacKey, b.BolgeKey,
               COUNT(*), SUM(CASE WHEN t.Durum = 'KARSILANAMADI' THEN 1 ELSE 0 END)
        FROM dbo.IlacTalep t
        JOIN dw.DimIlac di  ON di.IlacId = t.IlacId
        JOIN dw.DimBolge b  ON b.Il = t.Il AND b.Ilce = t.Ilce
        WHERE t.TalepZamani >= @BasZ AND t.TalepZamani < @BitZ
        GROUP BY CAST(t.TalepZamani AS DATE), di.IlacKey, b.BolgeKey;
        SET @Satir += @@ROWCOUNT;

        INSERT INTO dw.FactVitalOlcum (TarihKey, HastaKey, VitalKod, OlcumSayisi, KritikSayisi, OrtalamaDeger)
        SELECT CONVERT(INT, FORMAT(CAST(o.OlcumZamani AS DATE), 'yyyyMMdd')), dh.HastaKey, vt.Kod,
               COUNT(*), SUM(CASE WHEN o.Deger < vt.KritikAlt OR o.Deger > vt.KritikUst THEN 1 ELSE 0 END),
               CAST(AVG(o.Deger) AS DECIMAL(7,2))
        FROM dbo.VitalOlcum o
        JOIN dbo.VitalTur vt ON vt.VitalTurId = o.VitalTurId
        JOIN dw.DimHasta dh  ON dh.HastaId = o.HastaId
        WHERE o.OlcumZamani >= @BasZ AND o.OlcumZamani < @BitZ
        GROUP BY CAST(o.OlcumZamani AS DATE), dh.HastaKey, vt.Kod;
        SET @Satir += @@ROWCOUNT;

        COMMIT TRANSACTION;

        UPDATE dw.EtlCalismaLog SET Durum = 'BASARILI', BitisZamani = SYSDATETIME(), YuklenenSatir = @Satir
        WHERE CalismaId = @CalismaId;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        UPDATE dw.EtlCalismaLog SET Durum = 'HATALI', BitisZamani = SYSDATETIME(), HataMesaji = ERROR_MESSAGE()
        WHERE CalismaId = @CalismaId;
        THROW;
    END CATCH
END;
GO

/* OLAP 1: aylık KPI (tedavi uyumu, geciken doz, aşı tamamlanma, karşılanmayan talep, kritik vital) */
CREATE OR ALTER VIEW dw.vw_AylikKpi
AS
WITH Ay AS (SELECT DISTINCT Yil, Ay FROM dw.DimTarih),
Doz AS (
    SELECT t.Yil, t.Ay, SUM(f.PlanlananDoz) AS PlanlananDoz,
           SUM(f.ZamanindaAlinan + f.GecAlinan) AS AlinanDoz, SUM(f.GecAlinan) AS GecikenDoz, SUM(f.Kacirilan) AS KacirilanDoz
    FROM dw.FactDozUyum f JOIN dw.DimTarih t ON t.TarihKey = f.TarihKey GROUP BY t.Yil, t.Ay),
Asi AS (
    SELECT t.Yil, t.Ay, SUM(f.PlanlananAsi) AS PlanlananAsi, SUM(f.UygulananAsi) AS UygulananAsi
    FROM dw.FactAsiTakip f JOIN dw.DimTarih t ON t.TarihKey = f.TarihKey GROUP BY t.Yil, t.Ay),
Talep AS (
    SELECT t.Yil, t.Ay, SUM(f.TalepSayisi) AS TalepSayisi, SUM(f.KarsilanmayanSayisi) AS KarsilanmayanTalep
    FROM dw.FactIlacTalep f JOIN dw.DimTarih t ON t.TarihKey = f.TarihKey GROUP BY t.Yil, t.Ay),
Vital AS (
    SELECT t.Yil, t.Ay, SUM(f.OlcumSayisi) AS OlcumSayisi, SUM(f.KritikSayisi) AS KritikVitalUyari
    FROM dw.FactVitalOlcum f JOIN dw.DimTarih t ON t.TarihKey = f.TarihKey GROUP BY t.Yil, t.Ay)
SELECT a.Yil, a.Ay,
       ISNULL(d.PlanlananDoz, 0) AS PlanlananDoz,
       CAST(100.0 * d.AlinanDoz / NULLIF(d.PlanlananDoz, 0) AS DECIMAL(5,2)) AS TedaviUyumOrani,
       ISNULL(d.GecikenDoz, 0) AS GecikenDozSayisi,
       ISNULL(d.KacirilanDoz, 0) AS KacirilanDozSayisi,
       CAST(100.0 * s.UygulananAsi / NULLIF(s.PlanlananAsi, 0) AS DECIMAL(5,2)) AS AsiTamamlanmaOrani,
       ISNULL(tl.KarsilanmayanTalep, 0) AS KarsilanmayanTalep,
       ISNULL(v.KritikVitalUyari, 0) AS KritikVitalUyari
FROM Ay a
LEFT JOIN Doz d    ON d.Yil = a.Yil AND d.Ay = a.Ay
LEFT JOIN Asi s    ON s.Yil = a.Yil AND s.Ay = a.Ay
LEFT JOIN Talep tl ON tl.Yil = a.Yil AND tl.Ay = a.Ay
LEFT JOIN Vital v  ON v.Yil = a.Yil AND v.Ay = a.Ay
WHERE d.PlanlananDoz IS NOT NULL OR s.PlanlananAsi IS NOT NULL OR tl.TalepSayisi IS NOT NULL OR v.OlcumSayisi IS NOT NULL;
GO

/* OLAP 2: tedavi uyum küpü - yaş grubu x etken madde x ay, ROLLUP ile ara ve genel toplamlar */
CREATE OR ALTER VIEW dw.vw_TedaviUyumKupu
AS
SELECT t.Yil, t.Ay, h.YasGrubu, i.EtkenMadde,
       GROUPING_ID(t.Yil, t.Ay, h.YasGrubu, i.EtkenMadde) AS ToplamSeviyesi,
       SUM(f.PlanlananDoz) AS PlanlananDoz,
       SUM(f.ZamanindaAlinan + f.GecAlinan) AS AlinanDoz,
       SUM(f.Kacirilan) AS KacirilanDoz,
       CAST(100.0 * SUM(f.ZamanindaAlinan + f.GecAlinan) / NULLIF(SUM(f.PlanlananDoz), 0) AS DECIMAL(5,2)) AS UyumOrani
FROM dw.FactDozUyum f
JOIN dw.DimTarih t ON t.TarihKey = f.TarihKey
JOIN dw.DimHasta h ON h.HastaKey = f.HastaKey
JOIN dw.DimIlac i  ON i.IlacKey = f.IlacKey
GROUP BY ROLLUP (t.Yil, t.Ay, h.YasGrubu, i.EtkenMadde);
GO

/* OLAP 3: karşılanmayan talep küpü - il x ilaç, CUBE ile tüm kombinasyonlar */
CREATE OR ALTER VIEW dw.vw_TalepBolgeKupu
AS
SELECT b.Il, i.IlacAd,
       GROUPING(b.Il) AS IlToplamMi, GROUPING(i.IlacAd) AS IlacToplamMi,
       SUM(f.TalepSayisi) AS TalepSayisi, SUM(f.KarsilanmayanSayisi) AS KarsilanmayanSayisi
FROM dw.FactIlacTalep f
JOIN dw.DimBolge b ON b.BolgeKey = f.BolgeKey
JOIN dw.DimIlac i  ON i.IlacKey = f.IlacKey
GROUP BY CUBE (b.Il, i.IlacAd);
GO

/* Ön yüz rapor panosu: son 30 günün tek satırlık KPI özeti (Gateway: GET /api/raporlar/kpi) */
CREATE OR ALTER VIEW dw.vw_KpiPanosu
AS
SELECT
    (SELECT CAST(100.0 * SUM(ZamanindaAlinan + GecAlinan) / NULLIF(SUM(PlanlananDoz), 0) AS DECIMAL(5,2))
       FROM dw.FactDozUyum f JOIN dw.DimTarih t ON t.TarihKey = f.TarihKey
      WHERE t.Tarih >= DATEADD(DAY, -30, CAST(SYSDATETIME() AS DATE))) AS TedaviUyumOrani,
    (SELECT ISNULL(SUM(GecAlinan), 0)
       FROM dw.FactDozUyum f JOIN dw.DimTarih t ON t.TarihKey = f.TarihKey
      WHERE t.Tarih >= DATEADD(DAY, -30, CAST(SYSDATETIME() AS DATE))) AS GecikenDozSayisi,
    (SELECT CAST(100.0 * SUM(UygulananAsi) / NULLIF(SUM(PlanlananAsi), 0) AS DECIMAL(5,2))
       FROM dw.FactAsiTakip f JOIN dw.DimTarih t ON t.TarihKey = f.TarihKey
      WHERE t.Tarih <= CAST(SYSDATETIME() AS DATE)) AS AsiTamamlanmaOrani,
    (SELECT ISNULL(SUM(KarsilanmayanSayisi), 0)
       FROM dw.FactIlacTalep f JOIN dw.DimTarih t ON t.TarihKey = f.TarihKey
      WHERE t.Tarih >= DATEADD(DAY, -30, CAST(SYSDATETIME() AS DATE))) AS KarsilanmayanTalep,
    (SELECT ISNULL(SUM(KritikSayisi), 0)
       FROM dw.FactVitalOlcum f JOIN dw.DimTarih t ON t.TarihKey = f.TarihKey
      WHERE t.Tarih >= DATEADD(DAY, -30, CAST(SYSDATETIME() AS DATE))) AS KritikVitalUyari,
    (SELECT MAX(BitisZamani) FROM dw.EtlCalismaLog WHERE Durum = 'BASARILI') AS SonEtlZamani;
GO
