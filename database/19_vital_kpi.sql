/* =====================================================================
   e-İlaç | 19 - Vital ölçüm takibi ve KPI raporlama (Osman)
   01-18'deki tablolara dokunmaz; yalnız UDF / SP ekler. Tekrar çalıştırılabilir.

   Vital (dbo.VitalOlcum, dbo.VitalTur, dbo.fn_VitalDurum - 01/03'te tanımlı)
     fn_VitalYazmaYetkisi  : ölçümü kim girebilir (hasta, yakını, ADMIN; doktor yalnız okur)
     sp_VitalOlcumKaydet   : ölçüm kaydı; kritikse hasta tarafına ve hastanın doktorlarına VITAL bildirimi
     fn_HastaVitalOzet     : türe göre özet (son değer, değişim, min/maks/ortalama, kritik sayısı)

   KPI (dw.vw_KpiPanosu, dw.vw_AylikKpi, dw.sp_EtlCalistir - 06'da tanımlı)
     sp_KpiYenile          : veri ambarını son N gün için yeniden yükler (dw.sp_EtlCalistir sarmalayıcısı).
                             Uygulama login'i (rol_uygulama) dw.sp_EtlCalistir'i doğrudan çalıştıramaz; bu yordam
                             dbo şemasında olduğu için sahiplik zinciri üzerinden çalıştırır. Gateway'de yalnız ADMIN.
     fn_KpiDurumu          : KPI verisinin ne zaman yüklendiği ve güncel olup olmadığı

   Hata numaraları: 50140-50149.
   ===================================================================== */
USE EIlacDB;
GO

/* =====================================================================
   VİTAL ÖLÇÜMLER
   ===================================================================== */

/* Ölçümü kim girebilir? Hasta, kayıtlı herhangi bir yakını (ölçümü çoğu zaman bakım veren yapar), ADMIN.
   Doktor ölçümleri görür (fn_HastaErisimVarMi) ama girmez. */
CREATE OR ALTER FUNCTION dbo.fn_VitalYazmaYetkisi (@HastaId INT, @KullaniciId INT)
RETURNS BIT
AS
BEGIN
    DECLARE @Rol VARCHAR(20) = dbo.fn_AktifRolKodu(@KullaniciId);
    IF @Rol IS NULL RETURN 0;
    IF @Rol = 'ADMIN' RETURN 1;
    IF EXISTS (SELECT 1 FROM dbo.Hasta WHERE HastaId = @HastaId AND KullaniciId = @KullaniciId) RETURN 1;
    IF EXISTS (SELECT 1 FROM dbo.HastaYakin WHERE HastaId = @HastaId AND YakinKullaniciId = @KullaniciId) RETURN 1;
    RETURN 0;
END;
GO

/* Ölçüm kaydı.
   Girdi denetimi: tür VitalTur'da olmalı; değer türe göre makul aralıkta olmalı (giriş hatalarını yakalamak için,
   kritik eşik değildir); ölçüm zamanı gelecekte (5 dk pay) veya 30 günden eski olamaz.
   @Durum: DUSUK | NORMAL | YUKSEK (dbo.fn_VitalDurum). NORMAL değilse VITAL bildirimi gider:
     hasta + bildirim alan yakınlar (fn_HastaBildirimAlicilari) ve hastaya reçete yazmış doktorlar; ölçümü giren hariç. */
CREATE OR ALTER PROCEDURE dbo.sp_VitalOlcumKaydet
    @HastaId        INT,
    @KullaniciId    INT,
    @TurKod         VARCHAR(20),
    @Deger          DECIMAL(7,2),
    @OlcumZamani    DATETIME2(0)  = NULL,
    @Kaynak         VARCHAR(10)   = 'MANUEL',
    @Notlar         NVARCHAR(200) = NULL,
    @OlcumId        BIGINT        = NULL OUTPUT,
    @Durum          VARCHAR(10)   = NULL OUTPUT,
    @BildirimSayisi INT           = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    SET @BildirimSayisi = 0;

    DECLARE @Simdi DATETIME2(0) = SYSDATETIME();
    DECLARE @TurId TINYINT, @TurAd NVARCHAR(60), @Birim NVARCHAR(20), @Alt DECIMAL(7,2), @Ust DECIMAL(7,2),
            @MakulAlt DECIMAL(7,2), @MakulUst DECIMAL(7,2), @HastaAdSoyad NVARCHAR(130), @Hata NVARCHAR(400),
            @Mesaj NVARCHAR(400);

    SET @OlcumZamani = ISNULL(@OlcumZamani, @Simdi);
    SET @Kaynak = ISNULL(@Kaynak, 'MANUEL');

    SELECT @HastaAdSoyad = Ad + N' ' + Soyad FROM dbo.Hasta WHERE HastaId = @HastaId;
    IF @HastaAdSoyad IS NULL THROW 50140, N'Hasta bulunamadı.', 1;
    IF dbo.fn_VitalYazmaYetkisi(@HastaId, @KullaniciId) = 0
        THROW 50141, N'Bu hasta için ölçüm girme yetkiniz yok.', 1;

    SELECT @TurId = VitalTurId, @TurAd = Ad, @Birim = Birim, @Alt = KritikAlt, @Ust = KritikUst
    FROM dbo.VitalTur WHERE Kod = @TurKod;
    IF @TurId IS NULL
    BEGIN
        SELECT @Hata = CONCAT(N'Geçersiz ölçüm türü. Geçerli türler: ',
                              STRING_AGG(CAST(Kod AS NVARCHAR(MAX)), N', ') WITHIN GROUP (ORDER BY VitalTurId), N'.')
        FROM dbo.VitalTur;
        THROW 50142, @Hata, 1;
    END;

    /* Makul aralık: bunun dışı neredeyse kesin giriş hatasıdır (ör. ateş 375, nabız 7). */
    SELECT @MakulAlt = CASE @TurKod WHEN 'NABIZ' THEN 20 WHEN 'KAN_SEKERI' THEN 20 WHEN 'SISTOLIK' THEN 50
                                    WHEN 'DIASTOLIK' THEN 30 WHEN 'ATES' THEN 30 WHEN 'SPO2' THEN 50 ELSE 0.01 END,
           @MakulUst = CASE @TurKod WHEN 'NABIZ' THEN 250 WHEN 'KAN_SEKERI' THEN 800 WHEN 'SISTOLIK' THEN 260
                                    WHEN 'DIASTOLIK' THEN 160 WHEN 'ATES' THEN 45 WHEN 'SPO2' THEN 100 ELSE 999.99 END;
    IF @Deger IS NULL OR @Deger < @MakulAlt OR @Deger > @MakulUst
    BEGIN
        SET @Hata = CONCAT(@TurAd, N' için değer ', CAST(CAST(@MakulAlt AS FLOAT) AS NVARCHAR(20)), N'-',
                           CAST(CAST(@MakulUst AS FLOAT) AS NVARCHAR(20)), N' ', @Birim, N' aralığında olmalıdır.');
        THROW 50143, @Hata, 1;
    END;
    IF @OlcumZamani > DATEADD(MINUTE, 5, @Simdi) OR @OlcumZamani < DATEADD(DAY, -30, @Simdi)
        THROW 50144, N'Ölçüm zamanı gelecekte veya 30 günden eski olamaz.', 1;
    IF @Kaynak NOT IN ('MANUEL', 'CIHAZ')
        THROW 50145, N'Kaynak MANUEL veya CIHAZ olmalıdır.', 1;

    SET @Durum = dbo.fn_VitalDurum(@TurId, @Deger);

    BEGIN TRANSACTION;

    INSERT INTO dbo.VitalOlcum (HastaId, VitalTurId, Deger, OlcumZamani, Kaynak, Notlar)
    VALUES (@HastaId, @TurId, @Deger, @OlcumZamani, @Kaynak, NULLIF(LTRIM(RTRIM(@Notlar)), N''));
    SET @OlcumId = SCOPE_IDENTITY();

    IF @Durum <> 'NORMAL'
    BEGIN
        SET @Mesaj = CONCAT(N'Kritik ölçüm: ', @TurAd, N' ', REPLACE(CAST(CAST(@Deger AS FLOAT) AS NVARCHAR(20)), N'.', N','),
                            N' ', @Birim, N' (', CASE @Durum WHEN 'YUKSEK' THEN N'yüksek' ELSE N'düşük' END,
                            N'; aralık ', CAST(CAST(@Alt AS FLOAT) AS NVARCHAR(20)), N'-', CAST(CAST(@Ust AS FLOAT) AS NVARCHAR(20)),
                            N'), ', CONVERT(VARCHAR(10), @OlcumZamani, 104), N' ', CONVERT(CHAR(5), @OlcumZamani, 108), N'.');

        INSERT INTO dbo.Bildirim (KullaniciId, Tur, Mesaj)
        SELECT x.KullaniciId, 'VITAL', x.Mesaj
        FROM (
            SELECT a.KullaniciId,
                   CASE WHEN a.KendisiMi = 1 THEN @Mesaj ELSE CONCAT(@HastaAdSoyad, N' - ', @Mesaj) END AS Mesaj
            FROM dbo.fn_HastaBildirimAlicilari(@HastaId) a
            UNION
            SELECT DISTINCT d.KullaniciId, CONCAT(@HastaAdSoyad, N' - ', @Mesaj)
            FROM dbo.Recete r
            JOIN dbo.Doktor d ON d.DoktorId = r.DoktorId
            WHERE r.HastaId = @HastaId AND d.KullaniciId IS NOT NULL
        ) x
        WHERE x.KullaniciId <> @KullaniciId;
        SET @BildirimSayisi = @@ROWCOUNT;
    END;

    COMMIT TRANSACTION;
END;
GO

/* Türe göre özet: son @Gun gündeki ölçümler. Değişim = son değer - bir önceki değer. */
CREATE OR ALTER FUNCTION dbo.fn_HastaVitalOzet (@HastaId INT, @Gun INT)
RETURNS TABLE
AS
RETURN
    SELECT t.VitalTurId, t.Kod, t.Ad, t.Birim, t.KritikAlt, t.KritikUst,
           a.OlcumSayisi, a.KritikSayisi, a.Ortalama, a.EnDusuk, a.EnYuksek,
           s.Deger AS SonDeger, s.OlcumZamani AS SonOlcumZamani, dbo.fn_VitalDurum(t.VitalTurId, s.Deger) AS SonDurum,
           s.Deger - o.Deger AS Degisim
    FROM dbo.VitalTur t
    CROSS APPLY (
        /* SQL Server, SUM içindeki ifadede dış tablodan gelen KritikAlt/Ust ile v.Deger'i birlikte kabul etmez (8124).
           Eşik karşılaştırması satır bazında yapılır; toplam yalnız iç sorgunun kolonunu kullanır. */
        SELECT COUNT(*) AS OlcumSayisi,
               ISNULL(SUM(x.KritikMi), 0) AS KritikSayisi,
               CAST(AVG(x.Deger) AS DECIMAL(7,2)) AS Ortalama, MIN(x.Deger) AS EnDusuk, MAX(x.Deger) AS EnYuksek
        FROM (
            SELECT v.Deger,
                   CASE WHEN v.Deger < t.KritikAlt OR v.Deger > t.KritikUst THEN 1 ELSE 0 END AS KritikMi
            FROM dbo.VitalOlcum v
            WHERE v.HastaId = @HastaId AND v.VitalTurId = t.VitalTurId
              AND v.OlcumZamani >= DATEADD(DAY, -@Gun, SYSDATETIME())
        ) x
    ) a
    OUTER APPLY (
        SELECT TOP (1) v.Deger, v.OlcumZamani FROM dbo.VitalOlcum v
        WHERE v.HastaId = @HastaId AND v.VitalTurId = t.VitalTurId
        ORDER BY v.OlcumZamani DESC, v.OlcumId DESC
    ) s
    OUTER APPLY (
        SELECT v.Deger FROM dbo.VitalOlcum v
        WHERE v.HastaId = @HastaId AND v.VitalTurId = t.VitalTurId
        ORDER BY v.OlcumZamani DESC, v.OlcumId DESC
        OFFSET 1 ROWS FETCH NEXT 1 ROWS ONLY
    ) o
    WHERE a.OlcumSayisi > 0;
GO

/* =====================================================================
   KPI RAPORLAMA
   ===================================================================== */

/* Veri ambarını son @Gun gün için yeniden yükler (idempotent; dw.sp_EtlCalistir aralığı silip yeniden yükler).
   Takip servisinin zamanlayıcısı günde bir çağırır; POST /api/raporlar/kpi/yenile (ADMIN) elle tetikler. */
CREATE OR ALTER PROCEDURE dbo.sp_KpiYenile
    @Gun           INT = 35,
    @YuklenenSatir INT = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @Gun IS NULL OR @Gun NOT BETWEEN 1 AND 365
        THROW 50146, N'@Gun 1-365 arasında olmalıdır.', 1;

    DECLARE @Bitis DATE = CAST(SYSDATETIME() AS DATE);
    DECLARE @Baslangic DATE = DATEADD(DAY, -@Gun, @Bitis);

    EXEC dw.sp_EtlCalistir @Baslangic = @Baslangic, @Bitis = @Bitis;

    SELECT TOP (1) @YuklenenSatir = YuklenenSatir
    FROM dw.EtlCalismaLog
    WHERE Durum = 'BASARILI'
    ORDER BY CalismaId DESC;
END;
GO

/* KPI verisinin tazeliği: son başarılı ETL zamanı ve 26 saatten yeni mi (günlük yenileme + pay). */
CREATE OR ALTER FUNCTION dbo.fn_KpiDurumu ()
RETURNS TABLE
AS
RETURN
    SELECT s.SonEtlZamani,
           CASE WHEN s.SonEtlZamani IS NULL THEN NULL ELSE DATEDIFF(MINUTE, s.SonEtlZamani, SYSDATETIME()) END AS VeriYasiDakika,
           CAST(CASE WHEN s.SonEtlZamani >= DATEADD(HOUR, -26, SYSDATETIME()) THEN 1 ELSE 0 END AS BIT) AS GuncelMi
    FROM (SELECT MAX(BitisZamani) AS SonEtlZamani FROM dw.EtlCalismaLog WHERE Durum = 'BASARILI') s;
GO

GRANT SELECT ON dbo.fn_HastaVitalOzet TO rol_doktor;
GO

PRINT N'19_vital_kpi.sql: vital ölçüm ve KPI nesneleri hazır.';
GO
