/* =====================================================================
   e-İlaç | 03 - Kullanıcı tanımlı fonksiyonlar (UDF)
   Skaler: fn_YasHesapla, fn_TedaviUyumOrani, fn_OnayYetkisiVarMi,
           fn_SonrakiGuvenliDozZamani, fn_VitalDurum
   Tablo değerli (inline TVF): fn_HastaDozGecmisi, fn_MuadilIlaclar
   ===================================================================== */
USE EIlacDB;
GO

CREATE OR ALTER FUNCTION dbo.fn_YasHesapla (@DogumTarihi DATE, @Tarih DATE)
RETURNS INT
WITH SCHEMABINDING
AS
BEGIN
    RETURN DATEDIFF(YEAR, @DogumTarihi, @Tarih)
         - CASE WHEN DATEADD(YEAR, DATEDIFF(YEAR, @DogumTarihi, @Tarih), @DogumTarihi) > @Tarih THEN 1 ELSE 0 END;
END;
GO

/* Tedavi uyum oranı (%): zamanı geçmiş dozlardan alınanların (zamanında + geç) oranı. */
CREATE OR ALTER FUNCTION dbo.fn_TedaviUyumOrani (@HastaId INT, @Baslangic DATE, @Bitis DATE)
RETURNS DECIMAL(5,2)
AS
BEGIN
    DECLARE @Toplam INT, @Alinan INT;

    SELECT @Toplam = COUNT(*),
           @Alinan = SUM(CASE WHEN d.Durum IN ('ALINDI','GEC_ALINDI') THEN 1 ELSE 0 END)
    FROM dbo.DozPlani d
    JOIN dbo.ReceteKalem k ON k.ReceteKalemId = d.ReceteKalemId
    JOIN dbo.Recete r      ON r.ReceteId = k.ReceteId
    WHERE r.HastaId = @HastaId
      AND d.Durum <> 'IPTAL'
      AND d.OrijinalZaman >= @Baslangic
      AND d.OrijinalZaman <  DATEADD(DAY, 1, CAST(@Bitis AS DATETIME2(0)))
      AND d.OrijinalZaman <= SYSDATETIME();

    RETURN CASE WHEN ISNULL(@Toplam, 0) = 0 THEN NULL
                ELSE CAST(100.0 * @Alinan / @Toplam AS DECIMAL(5,2)) END;
END;
GO

/* Yaşlı yakını yetki matrisi: bu kullanıcı bu dozu "içti" olarak işaretleyebilir mi?
   HASTA          -> yalnız hastanın kendisi
   YAKIN          -> yalnız onay yetkili yakın
   ORTAK          -> hasta veya onay yetkili yakın
   KRITIKTE_YAKIN -> hasta; doz 30 dk'dan fazla gecikmişse onay yetkili yakın da */
CREATE OR ALTER FUNCTION dbo.fn_OnayYetkisiVarMi (@DozId BIGINT, @KullaniciId INT)
RETURNS BIT
AS
BEGIN
    DECLARE @HastaKullaniciId INT, @OnayModu VARCHAR(15), @Planlanan DATETIME2(0), @HastaId INT;

    SELECT @HastaId = h.HastaId, @HastaKullaniciId = h.KullaniciId,
           @OnayModu = h.OnayModu, @Planlanan = d.PlanlananZaman
    FROM dbo.DozPlani d
    JOIN dbo.ReceteKalem k ON k.ReceteKalemId = d.ReceteKalemId
    JOIN dbo.Recete r      ON r.ReceteId = k.ReceteId
    JOIN dbo.Hasta h       ON h.HastaId = r.HastaId
    WHERE d.DozId = @DozId;

    IF @HastaId IS NULL RETURN 0;

    DECLARE @Kendisi BIT = CASE WHEN @HastaKullaniciId = @KullaniciId THEN 1 ELSE 0 END;
    DECLARE @YetkiliYakin BIT = CASE WHEN EXISTS (
        SELECT 1 FROM dbo.HastaYakin y
        WHERE y.HastaId = @HastaId AND y.YakinKullaniciId = @KullaniciId AND y.OnayYetkisiVarMi = 1) THEN 1 ELSE 0 END;

    RETURN CASE @OnayModu
        WHEN 'HASTA' THEN @Kendisi
        WHEN 'YAKIN' THEN @YetkiliYakin
        WHEN 'ORTAK' THEN CASE WHEN @Kendisi = 1 OR @YetkiliYakin = 1 THEN 1 ELSE 0 END
        WHEN 'KRITIKTE_YAKIN' THEN CASE
            WHEN @Kendisi = 1 THEN 1
            WHEN @YetkiliYakin = 1 AND DATEDIFF(MINUTE, @Planlanan, SYSDATETIME()) > 30 THEN 1
            ELSE 0 END
        ELSE 0 END;
END;
GO

/* Geç alınan dozdan sonra bir sonraki dozun en erken güvenli zamanı. */
CREATE OR ALTER FUNCTION dbo.fn_SonrakiGuvenliDozZamani (@ReceteKalemId INT, @AlimZamani DATETIME2(0))
RETURNS DATETIME2(0)
AS
BEGIN
    DECLARE @Aralik SMALLINT = (SELECT MinDozAraligiDk FROM dbo.ReceteKalem WHERE ReceteKalemId = @ReceteKalemId);
    RETURN DATEADD(MINUTE, ISNULL(@Aralik, 240), @AlimZamani);
END;
GO

CREATE OR ALTER FUNCTION dbo.fn_VitalDurum (@VitalTurId TINYINT, @Deger DECIMAL(7,2))
RETURNS VARCHAR(10)
AS
BEGIN
    DECLARE @Alt DECIMAL(7,2), @Ust DECIMAL(7,2);
    SELECT @Alt = KritikAlt, @Ust = KritikUst FROM dbo.VitalTur WHERE VitalTurId = @VitalTurId;
    RETURN CASE WHEN @Deger < @Alt THEN 'DUSUK' WHEN @Deger > @Ust THEN 'YUKSEK' ELSE 'NORMAL' END;
END;
GO

/* Hastanın son N günlük doz geçmişi (ön yüz takvim / grafik ekranı). */
CREATE OR ALTER FUNCTION dbo.fn_HastaDozGecmisi (@HastaId INT, @GunSayisi INT)
RETURNS TABLE
AS
RETURN
    SELECT d.DozId, i.Ad AS IlacAd, k.DozMiktari, d.OrijinalZaman, d.PlanlananZaman,
           d.GerceklesenZaman, d.Durum, d.KaydirmaDakika, d.UyariSayisi
    FROM dbo.DozPlani d
    JOIN dbo.ReceteKalem k ON k.ReceteKalemId = d.ReceteKalemId
    JOIN dbo.Recete r      ON r.ReceteId = k.ReceteId
    JOIN dbo.Ilac i        ON i.IlacId = k.IlacId
    WHERE r.HastaId = @HastaId
      AND d.OrijinalZaman >= DATEADD(DAY, -@GunSayisi, CAST(CAST(SYSDATETIME() AS DATE) AS DATETIME2(0)))
      AND d.OrijinalZaman <  DATEADD(DAY, 1, CAST(CAST(SYSDATETIME() AS DATE) AS DATETIME2(0)));
GO

/* Aynı etken maddeli muadil ilaçlar (İlaçRadar eşdeğer önerisi için yerel katalog). */
CREATE OR ALTER FUNCTION dbo.fn_MuadilIlaclar (@IlacId INT)
RETURNS TABLE
AS
RETURN
    SELECT m.IlacId, m.Barkod, m.Ad, m.Form, m.Doz, m.Uretici
    FROM dbo.Ilac i
    JOIN dbo.Ilac m ON m.EtkenMaddeId = i.EtkenMaddeId AND m.IlacId <> i.IlacId AND m.AktifMi = 1
    WHERE i.IlacId = @IlacId;
GO
