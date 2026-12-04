/* =====================================================================
   e-İlaç | 05 - Saklı yordamlar (Stored Procedure)
   sp_DozPlaniOlustur        : reçete kalemi için doz takvimini üretir
   sp_DozAlimKaydet          : doz alındı -> geç doz ise sonraki dozları güvenli aralıkla kaydırır,
                               stoktan düşer ve bildirim üretir   [GEÇ DOZ KAYDIRMA]
   sp_IlacStokHareketKaydet  : ilaç alım / tüketim / düzeltme / iade akışı  [İLAÇ ALIM & STOK]
   sp_KacirilanDozlariIsle   : tekrarlayan uyarı ve kaçırıldı işaretleme (zamanlayıcı çağırır)
   sp_AsiTakvimiOlustur      : çocuk için aşı takvimini doğum tarihine göre oluşturur
   Trigger: trg_DozPlani_KaydirmaLog (doz geçmişi), trg_IlacStokHareket_Degistirilemez (defter)
   ===================================================================== */
USE EIlacDB;
GO

CREATE OR ALTER PROCEDURE dbo.sp_DozPlaniOlustur
    @ReceteKalemId INT,
    @EklenenSayisi INT = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @Bas DATE, @Bit DATE;
    SELECT @Bas = BaslangicTarihi, @Bit = BitisTarihi FROM dbo.ReceteKalem WHERE ReceteKalemId = @ReceteKalemId;
    IF @Bas IS NULL THROW 50001, N'Reçete kalemi bulunamadı.', 1;
    IF NOT EXISTS (SELECT 1 FROM dbo.ReceteKalemSaat WHERE ReceteKalemId = @ReceteKalemId)
        THROW 50002, N'Reçete kalemi için doz saati tanımlı değil.', 1;

    ;WITH Gunler AS (
        SELECT TOP (DATEDIFF(DAY, @Bas, @Bit) + 1)
               DATEADD(DAY, ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) - 1, @Bas) AS Gun
        FROM sys.all_objects a CROSS JOIN sys.all_objects b
    )
    INSERT INTO dbo.DozPlani (ReceteKalemId, OrijinalZaman, PlanlananZaman)
    SELECT @ReceteKalemId, z.Zaman, z.Zaman
    FROM Gunler g
    CROSS JOIN dbo.ReceteKalemSaat s
    CROSS APPLY (SELECT DATEADD(SECOND, DATEDIFF(SECOND, CAST('00:00' AS TIME(0)), s.Saat), CAST(g.Gun AS DATETIME2(0))) AS Zaman) z
    WHERE s.ReceteKalemId = @ReceteKalemId
      AND NOT EXISTS (SELECT 1 FROM dbo.DozPlani d WHERE d.ReceteKalemId = @ReceteKalemId AND d.OrijinalZaman = z.Zaman);

    SET @EklenenSayisi = @@ROWCOUNT;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_IlacStokHareketKaydet
    @ReceteKalemId INT,
    @HareketTipi   VARCHAR(10),      -- ALIM | TUKETIM | DUZELTME | IADE
    @Miktar        DECIMAL(7,2),     -- her zaman pozitif girilir; DUZELTME için +/- olabilir
    @DozId         BIGINT = NULL,
    @EczaneId      INT = NULL,
    @AyirtmaId     INT = NULL,
    @YeniStok      DECIMAL(7,2) = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @HareketTipi NOT IN ('ALIM','TUKETIM','DUZELTME','IADE') THROW 50010, N'Geçersiz hareket tipi.', 1;
    IF @Miktar = 0 OR (@HareketTipi <> 'DUZELTME' AND @Miktar < 0) THROW 50011, N'Miktar pozitif olmalıdır.', 1;

    DECLARE @Isaretli DECIMAL(7,2) = CASE WHEN @HareketTipi IN ('TUKETIM','IADE') THEN -@Miktar ELSE @Miktar END;
    DECLARE @Onceki DECIMAL(7,2), @Kritik INT, @HastaId INT, @IlacAd NVARCHAR(160);

    BEGIN TRY
        BEGIN TRANSACTION;

        SELECT @Onceki = k.KalanAdet, @Kritik = k.KritikStokAdet, @HastaId = r.HastaId, @IlacAd = i.Ad
        FROM dbo.ReceteKalem k WITH (UPDLOCK, ROWLOCK)
        JOIN dbo.Recete r ON r.ReceteId = k.ReceteId
        JOIN dbo.Ilac i   ON i.IlacId = k.IlacId
        WHERE k.ReceteKalemId = @ReceteKalemId;

        IF @Onceki IS NULL THROW 50012, N'Reçete kalemi bulunamadı.', 1;
        IF @Onceki + @Isaretli < 0 THROW 50013, N'Yetersiz stok: elde yeterli ilaç yok.', 1;

        SET @YeniStok = @Onceki + @Isaretli;

        UPDATE dbo.ReceteKalem SET KalanAdet = @YeniStok WHERE ReceteKalemId = @ReceteKalemId;

        INSERT INTO dbo.IlacStokHareket (ReceteKalemId, HareketTipi, Miktar, OncekiStok, SonrakiStok, DozId, EczaneId, AyirtmaId)
        VALUES (@ReceteKalemId, @HareketTipi, @Isaretli, @Onceki, @YeniStok, @DozId, @EczaneId, @AyirtmaId);

        -- İlaçRadar ayırtması üzerinden yapılan alım ayırtmayı kapatır.
        IF @HareketTipi = 'ALIM' AND @AyirtmaId IS NOT NULL
            UPDATE dbo.IlacAyirtma SET Durum = 'TESLIM_EDILDI'
            WHERE AyirtmaId = @AyirtmaId AND Durum IN ('BEKLIYOR','ONAYLANDI');

        -- Kritik eşiğin altına ilk kez inildiğinde hasta ve bildirim alan yakınlara uyarı.
        IF @Isaretli < 0 AND @YeniStok <= @Kritik AND @Onceki > @Kritik
            INSERT INTO dbo.Bildirim (KullaniciId, Tur, Mesaj)
            SELECT u.KullaniciId, 'STOK',
                   CONCAT(@IlacAd, N' için kalan adet ', CAST(@YeniStok AS INT), N'. İlaçRadar ile yakın eczane stoğunu kontrol edin.')
            FROM (SELECT h.KullaniciId FROM dbo.Hasta h WHERE h.HastaId = @HastaId AND h.KullaniciId IS NOT NULL
                  UNION
                  SELECT y.YakinKullaniciId FROM dbo.HastaYakin y WHERE y.HastaId = @HastaId AND y.BildirimAlirMi = 1) u;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        EXEC sys.sp_set_session_context @key = N'kaydirma_nedeni', @value = NULL;
        THROW;
    END CATCH
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_DozAlimKaydet
    @DozId                  BIGINT,
    @IsaretleyenKullaniciId INT,
    @AlimZamani             DATETIME2(0) = NULL,
    @ToleransDakika         INT = 30,
    @Durum                  VARCHAR(12) = NULL OUTPUT,
    @KaydirilanDozSayisi    INT = NULL OUTPUT,
    @Mesaj                  NVARCHAR(400) = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SET @AlimZamani = ISNULL(@AlimZamani, CAST(SYSDATETIME() AS DATETIME2(0)));
    SET @KaydirilanDozSayisi = 0;

    DECLARE @KalemId INT, @Planlanan DATETIME2(0), @Mevcut VARCHAR(12), @HastaId INT,
            @DozMiktari DECIMAL(5,2), @AralikDk SMALLINT, @IlacAd NVARCHAR(160);

    BEGIN TRY
        BEGIN TRANSACTION;

        SELECT @KalemId = d.ReceteKalemId, @Planlanan = d.PlanlananZaman, @Mevcut = d.Durum,
               @HastaId = r.HastaId, @DozMiktari = k.DozMiktari, @AralikDk = k.MinDozAraligiDk, @IlacAd = i.Ad
        FROM dbo.DozPlani d WITH (UPDLOCK, ROWLOCK)
        JOIN dbo.ReceteKalem k ON k.ReceteKalemId = d.ReceteKalemId
        JOIN dbo.Recete r      ON r.ReceteId = k.ReceteId
        JOIN dbo.Ilac i        ON i.IlacId = k.IlacId
        WHERE d.DozId = @DozId;

        IF @KalemId IS NULL THROW 50020, N'Doz bulunamadı.', 1;
        IF dbo.fn_OnayYetkisiVarMi(@DozId, @IsaretleyenKullaniciId) = 0
            THROW 50021, N'Bu kullanıcının dozu onaylama yetkisi yok.', 1;
        IF @Mevcut NOT IN ('BEKLIYOR','KACIRILDI') THROW 50022, N'Doz zaten işlenmiş.', 1;
        IF @AlimZamani < DATEADD(HOUR, -2, @Planlanan) THROW 50023, N'Doz planlanan saatten çok erken işaretlenemez.', 1;

        DECLARE @GecikmeDk INT = DATEDIFF(MINUTE, @Planlanan, @AlimZamani);
        SET @Durum = CASE WHEN @GecikmeDk > @ToleransDakika THEN 'GEC_ALINDI' ELSE 'ALINDI' END;

        UPDATE dbo.DozPlani
        SET Durum = @Durum, GerceklesenZaman = @AlimZamani,
            IsaretleyenKullaniciId = @IsaretleyenKullaniciId, GuncellemeZamani = SYSDATETIME()
        WHERE DozId = @DozId;

        /* Geç doz kaydırma: sonraki bekleyen dozlar, bir öncekinden en az MinDozAraligiDk sonra olacak
           şekilde zincirleme ileri alınır. Aralığı zaten yeterli olan ilk dozda zincir durur. */
        IF @Durum = 'GEC_ALINDI'
        BEGIN
            EXEC sys.sp_set_session_context @key = N'kaydirma_nedeni', @value = 'GEC_ALIM';
            DECLARE @OncekiZaman DATETIME2(0) = @AlimZamani,
                    @SonOrijinal DATETIME2(0) = (SELECT OrijinalZaman FROM dbo.DozPlani WHERE DozId = @DozId),
                    @SiradakiId BIGINT, @SiradakiZaman DATETIME2(0), @SiradakiOrijinal DATETIME2(0), @YeniZaman DATETIME2(0);
            WHILE 1 = 1
            BEGIN
                SET @SiradakiId = NULL;
                SELECT TOP (1) @SiradakiId = DozId, @SiradakiZaman = PlanlananZaman, @SiradakiOrijinal = OrijinalZaman
                FROM dbo.DozPlani
                WHERE ReceteKalemId = @KalemId AND Durum = 'BEKLIYOR' AND OrijinalZaman > @SonOrijinal
                ORDER BY OrijinalZaman;

                IF @SiradakiId IS NULL BREAK;

                SET @YeniZaman = DATEADD(MINUTE, @AralikDk, @OncekiZaman);
                IF @SiradakiZaman >= @YeniZaman BREAK;

                UPDATE dbo.DozPlani
                SET PlanlananZaman = @YeniZaman,
                    KaydirmaDakika = KaydirmaDakika + DATEDIFF(MINUTE, @SiradakiZaman, @YeniZaman),
                    GuncellemeZamani = SYSDATETIME()
                WHERE DozId = @SiradakiId;

                SET @KaydirilanDozSayisi += 1;
                SET @OncekiZaman = @YeniZaman;
                SET @SonOrijinal = @SiradakiOrijinal;
            END
            EXEC sys.sp_set_session_context @key = N'kaydirma_nedeni', @value = NULL;
        END

        -- İlaç alım/stok akışı: alınan doz kadar stoktan düş.
        EXEC dbo.sp_IlacStokHareketKaydet @ReceteKalemId = @KalemId, @HareketTipi = 'TUKETIM',
             @Miktar = @DozMiktari, @DozId = @DozId;

        SET @Mesaj = CASE WHEN @Durum = 'GEC_ALINDI'
            THEN CONCAT(@IlacAd, N' ', @GecikmeDk, N' dk geç alındı. ', @KaydirilanDozSayisi,
                        N' sonraki doz güvenli aralığa (', @AralikDk, N' dk) göre kaydırıldı.')
            ELSE CONCAT(@IlacAd, N' zamanında alındı.') END;

        INSERT INTO dbo.Bildirim (KullaniciId, DozId, Tur, Mesaj)
        SELECT u.KullaniciId, @DozId, CASE WHEN @Durum = 'GEC_ALINDI' THEN 'GECIKME' ELSE 'DOZ' END, @Mesaj
        FROM (SELECT h.KullaniciId FROM dbo.Hasta h WHERE h.HastaId = @HastaId AND h.KullaniciId IS NOT NULL
              UNION
              SELECT y.YakinKullaniciId FROM dbo.HastaYakin y WHERE y.HastaId = @HastaId AND y.BildirimAlirMi = 1) u;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

/* Zamanlayıcı (ör. her 10 dk) çağırır. Tolerans geçince uyarı sayısını artırır;
   @MaxUyari'ya ulaşan doz KACIRILDI olur ve yakınlara da bildirilir. */
CREATE OR ALTER PROCEDURE dbo.sp_KacirilanDozlariIsle
    @ToleransDakika INT = 30,
    @UyariAraligiDk INT = 15,
    @MaxUyari       TINYINT = 3,
    @UyariSayisi    INT = NULL OUTPUT,
    @KacirilanSayisi INT = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @Simdi DATETIME2(0) = SYSDATETIME();
    DECLARE @Islenen TABLE (DozId BIGINT, HastaId INT, IlacAd NVARCHAR(160), YeniUyari TINYINT, Kacirildi BIT);

    BEGIN TRANSACTION;

    UPDATE d
    SET UyariSayisi = d.UyariSayisi + 1,
        Durum = CASE WHEN d.UyariSayisi + 1 >= @MaxUyari THEN 'KACIRILDI' ELSE d.Durum END,
        GuncellemeZamani = @Simdi
    OUTPUT inserted.DozId, r.HastaId, i.Ad, inserted.UyariSayisi,
           CASE WHEN inserted.Durum = 'KACIRILDI' THEN 1 ELSE 0 END
    INTO @Islenen
    FROM dbo.DozPlani d
    JOIN dbo.ReceteKalem k ON k.ReceteKalemId = d.ReceteKalemId
    JOIN dbo.Recete r      ON r.ReceteId = k.ReceteId
    JOIN dbo.Ilac i        ON i.IlacId = k.IlacId
    WHERE d.Durum = 'BEKLIYOR'
      AND d.PlanlananZaman < DATEADD(MINUTE, -(@ToleransDakika + d.UyariSayisi * @UyariAraligiDk), @Simdi);

    INSERT INTO dbo.Bildirim (KullaniciId, DozId, Tur, Mesaj)
    SELECT u.KullaniciId, x.DozId,
           CASE WHEN x.Kacirildi = 1 THEN 'KACIRILDI' ELSE 'DOZ' END,
           CASE WHEN x.Kacirildi = 1 THEN CONCAT(x.IlacAd, N' dozu kaçırıldı.')
                ELSE CONCAT(x.IlacAd, N' dozunu almayı unutmayın (', x.YeniUyari, N'. hatırlatma).') END
    FROM @Islenen x
    CROSS APPLY (
        SELECT h.KullaniciId FROM dbo.Hasta h WHERE h.HastaId = x.HastaId AND h.KullaniciId IS NOT NULL
        UNION
        SELECT y.YakinKullaniciId FROM dbo.HastaYakin y
        WHERE y.HastaId = x.HastaId AND y.BildirimAlirMi = 1 AND (x.Kacirildi = 1 OR x.YeniUyari >= 2)
    ) u;

    COMMIT TRANSACTION;

    SELECT @UyariSayisi = COUNT(*), @KacirilanSayisi = ISNULL(SUM(CAST(Kacirildi AS INT)), 0) FROM @Islenen;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_AsiTakvimiOlustur
    @HastaId INT,
    @EklenenSayisi INT = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Dogum DATE = (SELECT DogumTarihi FROM dbo.Hasta WHERE HastaId = @HastaId);
    IF @Dogum IS NULL THROW 50030, N'Hasta bulunamadı.', 1;

    INSERT INTO dbo.AsiKaydi (HastaId, AsiTanimId, PlanlananTarih)
    SELECT @HastaId, t.AsiTanimId, DATEADD(MONTH, t.OnerilenAy, @Dogum)
    FROM dbo.AsiTanim t
    WHERE NOT EXISTS (SELECT 1 FROM dbo.AsiKaydi a WHERE a.HastaId = @HastaId AND a.AsiTanimId = t.AsiTanimId);
    SET @EklenenSayisi = @@ROWCOUNT;

    UPDATE dbo.AsiKaydi SET Durum = 'GECIKTI'
    WHERE HastaId = @HastaId AND Durum = 'PLANLANDI' AND PlanlananTarih < CAST(SYSDATETIME() AS DATE);
END;
GO

/* =====================================================================
   Tetikleyiciler (trigger)
   ===================================================================== */

/* Doz geçmişi: PlanlananZaman her değiştiğinde DozKaydirmaLog'a satır yazar.
   Neden, çağıran SP'nin SESSION_CONTEXT('kaydirma_nedeni') değerinden gelir (yoksa MANUEL). */
CREATE OR ALTER TRIGGER dbo.trg_DozPlani_KaydirmaLog
ON dbo.DozPlani
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE(PlanlananZaman) RETURN;

    INSERT INTO dbo.DozKaydirmaLog (DozId, EskiZaman, YeniZaman, Neden)
    SELECT i.DozId, d.PlanlananZaman, i.PlanlananZaman,
           ISNULL(CAST(SESSION_CONTEXT(N'kaydirma_nedeni') AS VARCHAR(10)), 'MANUEL')
    FROM inserted i
    JOIN deleted d ON d.DozId = i.DozId
    WHERE i.PlanlananZaman <> d.PlanlananZaman;
END;
GO

/* Stok hareket defteri değiştirilemez (yalnız ekleme); düzeltme için DUZELTME hareketi yazılır. */
CREATE OR ALTER TRIGGER dbo.trg_IlacStokHareket_Degistirilemez
ON dbo.IlacStokHareket
INSTEAD OF UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    THROW 50040, N'Stok hareketleri güncellenemez; DUZELTME hareketi ekleyin.', 1;
END;
GO
