/* =====================================================================
   e-İlaç | 24 - Veri ambarına 5. boyut (DimVital) ve SSIS staging tabloları
   Boyutlar: DimTarih, DimHasta, DimIlac, DimBolge, DimVital
   Staging : stg.DimIlac, stg.IlacTalep, stg.DozUyum  (SSIS paketleri yazar)
   ===================================================================== */
USE EIlacDB;
GO

IF SCHEMA_ID(N'stg') IS NULL EXEC(N'CREATE SCHEMA stg AUTHORIZATION dbo');
GO

IF OBJECT_ID(N'dw.DimVital', N'U') IS NULL
BEGIN
    CREATE TABLE dw.DimVital (
        VitalKey   INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_DimVital PRIMARY KEY,
        VitalTurId TINYINT       NOT NULL CONSTRAINT UQ_DimVital_Tur UNIQUE,
        Kod        VARCHAR(20)   NOT NULL CONSTRAINT UQ_DimVital_Kod UNIQUE,
        Ad         NVARCHAR(60)  NOT NULL,
        Birim      NVARCHAR(20)  NOT NULL,
        KritikAlt  DECIMAL(7,2)  NOT NULL,
        KritikUst  DECIMAL(7,2)  NOT NULL
    );
END
GO

IF COL_LENGTH(N'dw.FactVitalOlcum', N'VitalKey') IS NULL
    ALTER TABLE dw.FactVitalOlcum ADD VitalKey INT NULL;
GO

IF OBJECT_ID(N'stg.DimIlac', N'U') IS NULL
    CREATE TABLE stg.DimIlac (
        IlacId     INT           NOT NULL,
        IlacAd     NVARCHAR(160) NOT NULL,
        EtkenMadde NVARCHAR(120) NOT NULL,
        Form       VARCHAR(20)   NOT NULL,
        ReceteTuru VARCHAR(10)   NOT NULL
    );

IF OBJECT_ID(N'stg.IlacTalep', N'U') IS NULL
    CREATE TABLE stg.IlacTalep (
        TarihKey            INT NOT NULL,
        IlacKey             INT NOT NULL,
        BolgeKey            INT NOT NULL,
        TalepSayisi         INT NOT NULL,
        KarsilanmayanSayisi INT NOT NULL
    );

IF OBJECT_ID(N'stg.DozKaynak', N'U') IS NULL
    CREATE TABLE stg.DozKaynak (
        TarihKey    INT NOT NULL,
        HastaKey    INT NOT NULL,
        IlacKey     INT NOT NULL,
        Durum       VARCHAR(12) NOT NULL,
        GecikmeDk   INT NOT NULL
    );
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

        MERGE dw.DimVital AS v
        USING (SELECT VitalTurId, Kod, Ad, Birim, KritikAlt, KritikUst FROM dbo.VitalTur) AS s
        ON v.VitalTurId = s.VitalTurId
        WHEN MATCHED AND (v.Kod <> s.Kod OR v.Ad <> s.Ad OR v.Birim <> s.Birim OR v.KritikAlt <> s.KritikAlt OR v.KritikUst <> s.KritikUst)
            THEN UPDATE SET Kod = s.Kod, Ad = s.Ad, Birim = s.Birim, KritikAlt = s.KritikAlt, KritikUst = s.KritikUst
        WHEN NOT MATCHED THEN INSERT (VitalTurId, Kod, Ad, Birim, KritikAlt, KritikUst)
            VALUES (s.VitalTurId, s.Kod, s.Ad, s.Birim, s.KritikAlt, s.KritikUst);

        DELETE FROM dw.FactDozUyum    WHERE TarihKey BETWEEN CONVERT(INT, FORMAT(@Baslangic,'yyyyMMdd')) AND CONVERT(INT, FORMAT(@Bitis,'yyyyMMdd'));
        DELETE FROM dw.FactIlacTalep  WHERE TarihKey BETWEEN CONVERT(INT, FORMAT(@Baslangic,'yyyyMMdd')) AND CONVERT(INT, FORMAT(@Bitis,'yyyyMMdd'));
        DELETE FROM dw.FactVitalOlcum WHERE TarihKey BETWEEN CONVERT(INT, FORMAT(@Baslangic,'yyyyMMdd')) AND CONVERT(INT, FORMAT(@Bitis,'yyyyMMdd'));
        DELETE FROM dw.FactAsiTakip   WHERE TarihKey BETWEEN CONVERT(INT, FORMAT(@Baslangic,'yyyyMMdd')) AND CONVERT(INT, FORMAT(@Bitis,'yyyyMMdd'));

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

        INSERT INTO dw.FactVitalOlcum (TarihKey, HastaKey, VitalKod, VitalKey, OlcumSayisi, KritikSayisi, OrtalamaDeger)
        SELECT CONVERT(INT, FORMAT(CAST(o.OlcumZamani AS DATE), 'yyyyMMdd')), dh.HastaKey, vt.Kod, dv.VitalKey,
               COUNT(*), SUM(CASE WHEN o.Deger < vt.KritikAlt OR o.Deger > vt.KritikUst THEN 1 ELSE 0 END),
               CAST(AVG(o.Deger) AS DECIMAL(7,2))
        FROM dbo.VitalOlcum o
        JOIN dbo.VitalTur vt ON vt.VitalTurId = o.VitalTurId
        JOIN dw.DimHasta dh  ON dh.HastaId = o.HastaId
        JOIN dw.DimVital dv  ON dv.VitalTurId = o.VitalTurId
        WHERE o.OlcumZamani >= @BasZ AND o.OlcumZamani < @BitZ
        GROUP BY CAST(o.OlcumZamani AS DATE), dh.HastaKey, vt.Kod, dv.VitalKey;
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

/* SSIS paketlerinin staging'den ambarı tamamlaması için ortak yükleme. */
CREATE OR ALTER PROCEDURE dw.sp_SsisSonrasiYukle
AS
BEGIN
    SET NOCOUNT ON;
    MERGE dw.DimIlac AS d
    USING (SELECT IlacId, IlacAd, EtkenMadde, Form, ReceteTuru FROM stg.DimIlac) AS s
    ON d.IlacId = s.IlacId
    WHEN MATCHED THEN UPDATE SET IlacAd = s.IlacAd, EtkenMadde = s.EtkenMadde, Form = s.Form, ReceteTuru = s.ReceteTuru
    WHEN NOT MATCHED THEN INSERT (IlacId, IlacAd, EtkenMadde, Form, ReceteTuru)
        VALUES (s.IlacId, s.IlacAd, s.EtkenMadde, s.Form, s.ReceteTuru);

    DELETE f
    FROM dw.FactIlacTalep f
    WHERE EXISTS (SELECT 1 FROM stg.IlacTalep s WHERE s.TarihKey = f.TarihKey AND s.IlacKey = f.IlacKey AND s.BolgeKey = f.BolgeKey);

    INSERT INTO dw.FactIlacTalep (TarihKey, IlacKey, BolgeKey, TalepSayisi, KarsilanmayanSayisi)
    SELECT TarihKey, IlacKey, BolgeKey, TalepSayisi, KarsilanmayanSayisi FROM stg.IlacTalep;

    DELETE f
    FROM dw.FactDozUyum f
    WHERE EXISTS (SELECT 1 FROM stg.DozKaynak s WHERE s.TarihKey = f.TarihKey AND s.HastaKey = f.HastaKey AND s.IlacKey = f.IlacKey);

    INSERT INTO dw.FactDozUyum (TarihKey, HastaKey, IlacKey, PlanlananDoz, ZamanindaAlinan, GecAlinan, Kacirilan, ToplamGecikmeDk)
    SELECT TarihKey, HastaKey, IlacKey,
           COUNT(*),
           SUM(CASE WHEN Durum = 'ALINDI' THEN 1 ELSE 0 END),
           SUM(CASE WHEN Durum = 'GEC_ALINDI' THEN 1 ELSE 0 END),
           SUM(CASE WHEN Durum IN ('KACIRILDI','ATLANDI') THEN 1 ELSE 0 END),
           SUM(GecikmeDk)
    FROM stg.DozKaynak
    GROUP BY TarihKey, HastaKey, IlacKey;
END;
GO

CREATE OR ALTER VIEW dw.vw_VitalKupu
AS
SELECT t.Yil, t.Ay, h.YasGrubu, v.Ad AS VitalAd,
       GROUPING_ID(t.Yil, t.Ay, h.YasGrubu, v.Ad) AS ToplamSeviyesi,
       SUM(f.OlcumSayisi) AS OlcumSayisi,
       SUM(f.KritikSayisi) AS KritikSayisi,
       CAST(AVG(f.OrtalamaDeger) AS DECIMAL(7,2)) AS OrtalamaDeger
FROM dw.FactVitalOlcum f
JOIN dw.DimTarih t ON t.TarihKey = f.TarihKey
JOIN dw.DimHasta h ON h.HastaKey = f.HastaKey
LEFT JOIN dw.DimVital v ON v.VitalKey = f.VitalKey
GROUP BY CUBE (t.Yil, t.Ay, h.YasGrubu, v.Ad);
GO

/* Mevcut ambarı 5. boyutla doldur. */
DECLARE @Bitis DATE = CAST(SYSDATETIME() AS DATE);
DECLARE @Baslangic DATE = DATEADD(DAY, -90, @Bitis);
EXEC dw.sp_EtlCalistir @Baslangic = @Baslangic, @Bitis = @Bitis;
GO

UPDATE f SET VitalKey = v.VitalKey
FROM dw.FactVitalOlcum f
JOIN dw.DimVital v ON v.Kod = f.VitalKod
WHERE f.VitalKey IS NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_FactVital_DimVital')
    ALTER TABLE dw.FactVitalOlcum WITH NOCHECK
    ADD CONSTRAINT FK_FactVital_DimVital FOREIGN KEY (VitalKey) REFERENCES dw.DimVital(VitalKey);
GO

PRINT N'24_ambar_vital_boyut.sql: DimVital, staging ve 5 boyutlu ETL hazır.';
GO
