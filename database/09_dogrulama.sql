/* =====================================================================
   e-İlaç | 09 - Ders isterleri doğrulama ve senaryo testleri
   Veriyi kalıcı değiştirmez: senaryolar dış transaction içinde çalışıp geri alınır.
   ===================================================================== */
USE EIlacDB;
GO
SET NOCOUNT ON;

PRINT N'--- 1) Nesne sayıları (ister: 6+ tablo, 5+ view, 2+ SP, 2+ UDF) ---';
SELECT
    (SELECT COUNT(*) FROM sys.tables WHERE schema_id = SCHEMA_ID('dbo')) AS OperasyonelTablo,
    (SELECT COUNT(*) FROM sys.tables WHERE schema_id = SCHEMA_ID('dw'))  AS AmbarTablo,
    (SELECT COUNT(*) FROM sys.views)      AS ViewSayisi,
    (SELECT COUNT(*) FROM sys.procedures) AS SpSayisi,
    (SELECT COUNT(*) FROM sys.objects WHERE type IN ('FN','IF','TF')) AS UdfSayisi,
    (SELECT COUNT(*) FROM sys.indexes WHERE type_desc = 'NONCLUSTERED' AND is_primary_key = 0 AND is_unique_constraint = 0
        AND OBJECT_SCHEMA_NAME(object_id) IN ('dbo','dw') AND OBJECTPROPERTY(object_id, 'IsUserTable') = 1) AS NonclusteredIndeks,
    (SELECT COUNT(*) FROM sys.masked_columns) AS MaskeliKolon,
    (SELECT COUNT(*) FROM sys.triggers WHERE parent_class = 1) AS TriggerSayisi;

PRINT N'--- 2) Constraint türleri (ister: 3+ tür, toplam 5+) ---';
SELECT type_desc AS ConstraintTuru, COUNT(*) AS Adet
FROM sys.objects
WHERE type IN ('PK','F','UQ','C','D')
GROUP BY type_desc
ORDER BY Adet DESC;

PRINT N'--- 3) Senaryo: geç doz kaydırma + stok düşümü (geri alınır) ---';
BEGIN TRANSACTION;
    DECLARE @DozId BIGINT, @Plan DATETIME2(0);
    SELECT TOP (1) @DozId = d.DozId, @Plan = d.PlanlananZaman
    FROM dbo.DozPlani d
    WHERE d.ReceteKalemId = 1 AND d.Durum = 'BEKLIYOR' AND d.OrijinalZaman >= CAST(CAST(SYSDATETIME() AS DATE) AS DATETIME2(0))
    ORDER BY d.OrijinalZaman;

    SELECT N'ÖNCE' AS Asama, DozId, OrijinalZaman, PlanlananZaman, Durum, KaydirmaDakika
    FROM dbo.DozPlani WHERE ReceteKalemId = 1 AND OrijinalZaman BETWEEN @Plan AND DATEADD(DAY, 2, @Plan) ORDER BY OrijinalZaman;

    DECLARE @Durum VARCHAR(12), @Kaydirilan INT, @Mesaj NVARCHAR(400), @Alim DATETIME2(0) = DATEADD(MINUTE, 600, @Plan);
    -- Ayşe'nin oğlu Mehmet (KullaniciId=3) ORTAK onay modunda dozu 10 saat geç işaretliyor.
    EXEC dbo.sp_DozAlimKaydet @DozId = @DozId, @IsaretleyenKullaniciId = 3, @AlimZamani = @Alim,
         @Durum = @Durum OUTPUT, @KaydirilanDozSayisi = @Kaydirilan OUTPUT, @Mesaj = @Mesaj OUTPUT;
    SELECT @Durum AS Durum, @Kaydirilan AS KaydirilanDoz, @Mesaj AS Mesaj;

    SELECT N'SONRA' AS Asama, DozId, OrijinalZaman, PlanlananZaman, Durum, KaydirmaDakika
    FROM dbo.DozPlani WHERE ReceteKalemId = 1 AND OrijinalZaman BETWEEN @Plan AND DATEADD(DAY, 2, @Plan) ORDER BY OrijinalZaman;

    SELECT N'KAYDIRMA GEÇMİŞİ (trigger)' AS Asama, l.DozId, l.EskiZaman, l.YeniZaman, l.Neden
    FROM dbo.DozKaydirmaLog l JOIN dbo.DozPlani d ON d.DozId = l.DozId WHERE d.ReceteKalemId = 1 ORDER BY l.KaydirmaId;

    SELECT TOP (1) HareketTipi, Miktar, OncekiStok, SonrakiStok FROM dbo.IlacStokHareket ORDER BY HareketId DESC;


    PRINT N'Yetkisiz kullanıcı (doktor, KullaniciId=4) denemesi:';
    BEGIN TRY
        DECLARE @Diger BIGINT = (SELECT TOP (1) DozId FROM dbo.DozPlani WHERE ReceteKalemId = 2 AND Durum = 'BEKLIYOR' ORDER BY OrijinalZaman);
        EXEC dbo.sp_DozAlimKaydet @DozId = @Diger, @IsaretleyenKullaniciId = 4;
    END TRY
    BEGIN CATCH
        PRINT N'  Beklenen hata: ' + ERROR_MESSAGE();
    END CATCH
IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
GO

-- Trigger hatası transaction'ı geri alınamaz hale getirdiği için ayrı batch'te denenir.
BEGIN TRY
    UPDATE dbo.IlacStokHareket SET Miktar = 99 WHERE HareketId = 1;
END TRY
BEGIN CATCH
    PRINT N'  Stok defteri güncelleme (beklenen ret): ' + ERROR_MESSAGE();
END CATCH
GO

PRINT N'--- 4) Yetkilendirme ve maskeleme ---';
EXECUTE AS USER = 'usr_doktor_demo';
    SELECT TOP (2) HastaId, Ad, TcKimlikNo AS TcMaskeli, KronikNot AS KronikNotAcik FROM dbo.Hasta;
    BEGIN TRY
        SELECT TOP (1) Eposta FROM dbo.Kullanici;
    END TRY
    BEGIN CATCH
        PRINT N'  Doktor -> Kullanici (beklenen DENY): ' + ERROR_MESSAGE();
    END CATCH
REVERT;

EXECUTE AS USER = 'usr_analist_demo';
    SELECT * FROM dw.vw_KpiPanosu;
    BEGIN TRY
        SELECT TOP (1) TcKimlikNo FROM dbo.Hasta;
    END TRY
    BEGIN CATCH
        PRINT N'  Analist -> Hasta (beklenen DENY): ' + ERROR_MESSAGE();
    END CATCH
REVERT;

EXECUTE AS USER = 'usr_gateway';
    SELECT TOP (2) Eposta, Telefon FROM dbo.Kullanici;  -- UNMASK: açık
REVERT;
GO

PRINT N'--- 5) OLAP / analitik ---';
SELECT * FROM dw.vw_AylikKpi ORDER BY Yil, Ay;
SELECT TOP (10) * FROM dw.vw_TedaviUyumKupu ORDER BY ToplamSeviyesi DESC, Yil, Ay;
SELECT * FROM dw.vw_TalepBolgeKupu ORDER BY IlToplamMi, IlacToplamMi, Il;
SELECT TOP (10) * FROM dw.vw_VitalKupu ORDER BY ToplamSeviyesi DESC, Yil, Ay;
SELECT TOP (1) * FROM dw.EtlCalismaLog ORDER BY CalismaId DESC;
GO

PRINT N'--- 6) VTYS ambar: 5 boyut, ER diyagramı ---';
SELECT * FROM dw.vw_BoyutOzeti;
IF (SELECT COUNT(*) FROM dw.vw_BoyutOzeti) < 5
    THROW 50099, N'DOĞRULAMA: veri ambarında en az 5 boyut olmalıdır.', 1;
IF (SELECT Satir FROM dw.vw_BoyutOzeti WHERE Boyut = N'DimVital') < 1
    THROW 50099, N'DOĞRULAMA: DimVital dolu olmalıdır.', 1;
IF NOT EXISTS (SELECT 1 FROM dbo.sysdiagrams WHERE name = N'ER_Diyagrami' AND DATALENGTH(definition) > 0)
    THROW 50099, N'DOĞRULAMA: ER_Diyagrami sysdiagrams içinde olmalıdır.', 1;
PRINT N'  tamam';
GO
