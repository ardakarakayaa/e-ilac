/* =====================================================================
   e-İlaç | 16 - Yaşlı Yakını Onay Matrisi + Çocuk Aşı Takvimi (2026) + İlaç Tanıma / AI Prospektüs Özeti
   01-12'deki tablolara yalnız SÜTUN EKLER; veri silmez (tek istisna: 2026 takviminde artık olmayan
   aşı tanımlarının henüz UYGULANMAMIŞ plan satırları, bkz. Bölüm B-3). Tekrar çalıştırılabilir.

   A) YAŞLI YAKINI ONAY MATRİSİ (services/yakin)
      HastaYakin'e: IlacEklemeYetkisiVarMi, YakinYonetimYetkisiVarMi, EkleyenKullaniciId
      Recete'ye   : EkleyenKullaniciId (yakının/hastanın kendi eklediği ilaç izi)
      fn_YakinYonetimYetkisi     : yakın ekle/çıkar, yetki ve onay modu değiştir (hasta, yönetici yakın, ADMIN)
      fn_IlacEklemeYetkisi       : hastaya ilaç ekle (hasta, ilaç ekleme yetkili yakın, ADMIN)
      fn_YakinYetkiMatrisi       : hastanın tüm yakınları + her yetkinin etkin değeri (onay modu dahil)
      sp_HastaYakinEkle / sp_HastaYakinGuncelle / sp_HastaYakinKaldir / sp_HastaOnayModuGuncelle
      sp_KendiIlacimiEkle        : hasta veya yetkili yakın ilaç (reçetesiz kayıt) ekler, doz planı üretilir

   B) ÇOCUK AŞI TAKVİMİ (services/asi)  - T.C. Sağlık Bakanlığı Ulusal Çocukluk Dönemi Aşılama Takvimi 2026
      (1 Eylül 2026 itibarıyla güncel; asi.saglik.gov.tr)
      AsiTanim'e : DozEtiketi, AktifMi, TakvimSurumu, Aciklama ; takvim MERGE ile 2026'ya getirilir
      sp_AsiTakvimiOlustur (yalnız aktif tanımlar), fn_AsiYazmaYetkisi, sp_AsiUygulandiIsaretle,
      sp_AsiGeriAl, sp_AsiBildirimleriUret (7/1/0 gün kala, 1/7/30 gün gecikmede; hasta + bildirim alan yakınlar)

   C) İLAÇ TANIMA + AI PROSPEKTÜS ÖZETİ (services/ilac-tanima)
      ProspektusBelge : resmi KT/KÜB metni (TİTCK) - AI yalnız bu metni ve dbo.Prospektus'u özetler
      ProspektusOzet  : üretilen özetin önbelleği (kaynak metin SHA-256 + model)
      IlacTanimaLog   : barkod / karekod / görsel tanıma denetim kaydı

   Hata numaraları: 50100-50109 yakın, 50110-50119 aşı, 50120-50129 ilaç tanıma (50099 doğrulama;
   50070-50073 randevu yordamlarına aittir: 15_randevu_tablosu.sql).
   ===================================================================== */
USE EIlacDB;
GO

/* =====================================================================
   A) YAŞLI YAKINI ONAY MATRİSİ
   ===================================================================== */

IF COL_LENGTH('dbo.HastaYakin', 'IlacEklemeYetkisiVarMi') IS NULL
    ALTER TABLE dbo.HastaYakin ADD IlacEklemeYetkisiVarMi BIT NOT NULL
        CONSTRAINT DF_HastaYakin_IlacEkleme DEFAULT (0);
IF COL_LENGTH('dbo.HastaYakin', 'YakinYonetimYetkisiVarMi') IS NULL
    ALTER TABLE dbo.HastaYakin ADD YakinYonetimYetkisiVarMi BIT NOT NULL
        CONSTRAINT DF_HastaYakin_YakinYonetim DEFAULT (0);
IF COL_LENGTH('dbo.HastaYakin', 'EkleyenKullaniciId') IS NULL
    ALTER TABLE dbo.HastaYakin ADD EkleyenKullaniciId INT NULL
        CONSTRAINT FK_HastaYakin_Ekleyen REFERENCES dbo.Kullanici(KullaniciId);
IF COL_LENGTH('dbo.Recete', 'EkleyenKullaniciId') IS NULL
    ALTER TABLE dbo.Recete ADD EkleyenKullaniciId INT NULL
        CONSTRAINT FK_Recete_Ekleyen REFERENCES dbo.Kullanici(KullaniciId);
GO

/* Örnek veri: Mehmet annesi Ayşe'ye ilaç ekleyebilir; Elif hesabı olmayan oğlu Deniz'in velisi (yönetici).
   npm run db:guncelle bu dosyayı gerçek veride de çalıştırır: yalnız 08_ornek_veri.sql'deki demo hesaplara
   (e-posta ile) dokunur, başka kimsenin yetkisini değiştirmez. */
UPDATE y SET IlacEklemeYetkisiVarMi = 1
FROM dbo.HastaYakin y
JOIN dbo.Hasta h     ON h.HastaId = y.HastaId
JOIN dbo.Kullanici hk ON hk.KullaniciId = h.KullaniciId AND hk.Eposta = 'ayse@eilac.local'
JOIN dbo.Kullanici yk ON yk.KullaniciId = y.YakinKullaniciId AND yk.Eposta = 'mehmet@eilac.local'
WHERE y.IlacEklemeYetkisiVarMi = 0;
UPDATE y SET IlacEklemeYetkisiVarMi = 1, YakinYonetimYetkisiVarMi = 1
FROM dbo.HastaYakin y
JOIN dbo.Hasta h     ON h.HastaId = y.HastaId AND h.KullaniciId IS NULL AND h.Ad = N'Deniz' AND h.Soyad = N'Demir'
JOIN dbo.Kullanici yk ON yk.KullaniciId = y.YakinKullaniciId AND yk.Eposta = 'elif@eilac.local'
WHERE y.IlacEklemeYetkisiVarMi = 0 OR y.YakinYonetimYetkisiVarMi = 0;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_HastaYakin_Hasta' AND object_id = OBJECT_ID(N'dbo.HastaYakin'))
    CREATE NONCLUSTERED INDEX IX_HastaYakin_Hasta ON dbo.HastaYakin (HastaId)
        INCLUDE (YakinKullaniciId, OnayYetkisiVarMi, IlacEklemeYetkisiVarMi, YakinYonetimYetkisiVarMi, BildirimAlirMi);
GO

/* Aktif kullanıcının rol kodu (pasif / yok -> NULL). */
CREATE OR ALTER FUNCTION dbo.fn_AktifRolKodu (@KullaniciId INT)
RETURNS VARCHAR(20)
AS
BEGIN
    RETURN (SELECT r.Kod FROM dbo.Kullanici u JOIN dbo.Rol r ON r.RolId = u.RolId
            WHERE u.KullaniciId = @KullaniciId AND u.AktifMi = 1);
END;
GO

/* Yakın listesini ve onay modunu kim yönetir?
   - hastanın kendisi (hesabı varsa)
   - YakinYonetimYetkisiVarMi = 1 olan yakın (hesabı olmayan çocuk / yaşlı için veli, vasi)
   - ADMIN */
CREATE OR ALTER FUNCTION dbo.fn_YakinYonetimYetkisi (@HastaId INT, @KullaniciId INT)
RETURNS BIT
AS
BEGIN
    DECLARE @Rol VARCHAR(20) = dbo.fn_AktifRolKodu(@KullaniciId);
    IF @Rol IS NULL RETURN 0;
    IF @Rol = 'ADMIN' RETURN 1;
    IF EXISTS (SELECT 1 FROM dbo.Hasta WHERE HastaId = @HastaId AND KullaniciId = @KullaniciId) RETURN 1;
    IF EXISTS (SELECT 1 FROM dbo.HastaYakin WHERE HastaId = @HastaId AND YakinKullaniciId = @KullaniciId
                                              AND YakinYonetimYetkisiVarMi = 1) RETURN 1;
    RETURN 0;
END;
GO

/* Hastaya ilaç ekleyebilir mi? (hasta, ilaç ekleme yetkili yakın, ADMIN) */
CREATE OR ALTER FUNCTION dbo.fn_IlacEklemeYetkisi (@HastaId INT, @KullaniciId INT)
RETURNS BIT
AS
BEGIN
    DECLARE @Rol VARCHAR(20) = dbo.fn_AktifRolKodu(@KullaniciId);
    IF @Rol IS NULL RETURN 0;
    IF @Rol = 'ADMIN' RETURN 1;
    IF EXISTS (SELECT 1 FROM dbo.Hasta WHERE HastaId = @HastaId AND KullaniciId = @KullaniciId) RETURN 1;
    IF EXISTS (SELECT 1 FROM dbo.HastaYakin WHERE HastaId = @HastaId AND YakinKullaniciId = @KullaniciId
                                              AND IlacEklemeYetkisiVarMi = 1) RETURN 1;
    RETURN 0;
END;
GO

/* Yetki matrisi: hastanın kendisi + her yakın için etkin yetkiler.
   DozOnay: onay moduna göre "içti" işaretleyebilir mi
     HASTA -> yalnız hasta | YAKIN -> yalnız onay yetkili yakın | ORTAK -> ikisi de
     KRITIKTE_YAKIN -> hasta her zaman, onay yetkili yakın doz 30 dk'dan fazla gecikince (DozOnay = 'GECIKMEDE')
   Görme yetkisi: her yakın hastanın dozlarını görür (fn_HastaErisimVarMi). */
CREATE OR ALTER FUNCTION dbo.fn_YakinYetkiMatrisi (@HastaId INT)
RETURNS TABLE
AS
RETURN
    SELECT h.HastaId, h.KullaniciId, CAST('HASTA' AS VARCHAR(10)) AS Taraf, CAST(NULL AS VARCHAR(15)) AS Iliski,
           u.Ad + N' ' + u.Soyad AS AdSoyad, u.Eposta, h.OnayModu,
           CAST(CASE WHEN h.OnayModu IN ('HASTA','ORTAK','KRITIKTE_YAKIN') THEN 'EVET' ELSE 'HAYIR' END AS VARCHAR(10)) AS DozOnay,
           CAST(1 AS BIT) AS Gorur, CAST(1 AS BIT) AS IlacEkler, CAST(1 AS BIT) AS YakinYonetir, CAST(1 AS BIT) AS BildirimAlir,
           CAST(NULL AS INT) AS HastaYakinId, h.OlusturmaZamani
    FROM dbo.Hasta h
    JOIN dbo.Kullanici u ON u.KullaniciId = h.KullaniciId
    WHERE h.HastaId = @HastaId
    UNION ALL
    SELECT h.HastaId, y.YakinKullaniciId, 'YAKIN', y.Iliski, u.Ad + N' ' + u.Soyad, u.Eposta, h.OnayModu,
           CASE WHEN y.OnayYetkisiVarMi = 0 THEN 'HAYIR'
                WHEN h.OnayModu IN ('YAKIN','ORTAK') THEN 'EVET'
                WHEN h.OnayModu = 'KRITIKTE_YAKIN' THEN 'GECIKMEDE'
                ELSE 'HAYIR' END,
           CAST(1 AS BIT), y.IlacEklemeYetkisiVarMi, y.YakinYonetimYetkisiVarMi, y.BildirimAlirMi,
           y.HastaYakinId, y.OlusturmaZamani
    FROM dbo.HastaYakin y
    JOIN dbo.Hasta h     ON h.HastaId = y.HastaId
    JOIN dbo.Kullanici u ON u.KullaniciId = y.YakinKullaniciId
    WHERE y.HastaId = @HastaId;
GO

/* Onay modu yakın gerektiriyorsa en az bir onay yetkili yakın olmalı; hesabı olmayan hasta yalnız YAKIN olabilir. */
CREATE OR ALTER PROCEDURE dbo.sp_OnayModuTutarliligiKontrol
    @HastaId INT,
    @OnayModu VARCHAR(15)
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @HesapVar BIT = CASE WHEN EXISTS (SELECT 1 FROM dbo.Hasta WHERE HastaId = @HastaId AND KullaniciId IS NOT NULL) THEN 1 ELSE 0 END;
    DECLARE @OnayliYakin INT = (SELECT COUNT(*) FROM dbo.HastaYakin WHERE HastaId = @HastaId AND OnayYetkisiVarMi = 1);

    IF @OnayModu NOT IN ('HASTA','YAKIN','ORTAK','KRITIKTE_YAKIN')
        THROW 50106, N'Onay modu HASTA, YAKIN, ORTAK veya KRITIKTE_YAKIN olmalıdır.', 1;
    IF @HesapVar = 0 AND @OnayModu <> 'YAKIN'
        THROW 50107, N'Hesabı olmayan hasta (çocuk / bakıma muhtaç yaşlı) için onay modu yalnız YAKIN olabilir.', 1;
    IF @OnayModu IN ('YAKIN','KRITIKTE_YAKIN') AND @OnayliYakin = 0
        THROW 50107, N'Bu onay modu için en az bir onay yetkili yakın gerekir.', 1;
END;
GO

/* Yakın ekle: hasta (veya yönetici yakın) yakınını e-posta ile ekler. */
CREATE OR ALTER PROCEDURE dbo.sp_HastaYakinEkle
    @HastaId               INT,
    @IslemYapanKullaniciId INT,
    @YakinEposta           VARCHAR(120),
    @Iliski                VARCHAR(15),
    @OnayYetkisi           BIT = 0,
    @IlacEklemeYetkisi     BIT = 0,
    @YakinYonetimYetkisi   BIT = 0,
    @BildirimAlir          BIT = 1,
    @HastaYakinId          INT = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Hasta WHERE HastaId = @HastaId) THROW 50100, N'Hasta bulunamadı.', 1;
    IF dbo.fn_YakinYonetimYetkisi(@HastaId, @IslemYapanKullaniciId) = 0
        THROW 50101, N'Bu hastanın yakın listesini değiştirme yetkiniz yok.', 1;
    IF @Iliski NOT IN ('ES','EBEVEYN','COCUK','KARDES','BAKICI','DIGER')
        THROW 50106, N'İlişki ES, EBEVEYN, COCUK, KARDES, BAKICI veya DIGER olmalıdır.', 1;

    DECLARE @YakinId INT;
    SELECT @YakinId = KullaniciId FROM dbo.Kullanici WHERE Eposta = @YakinEposta AND AktifMi = 1;
    IF @YakinId IS NULL THROW 50102, N'Bu e-posta ile kayıtlı aktif kullanıcı yok. Yakınınız önce uygulamaya kaydolmalıdır.', 1;
    IF EXISTS (SELECT 1 FROM dbo.Hasta WHERE HastaId = @HastaId AND KullaniciId = @YakinId)
        THROW 50103, N'Hasta kendisini yakın olarak ekleyemez.', 1;
    IF EXISTS (SELECT 1 FROM dbo.HastaYakin WHERE HastaId = @HastaId AND YakinKullaniciId = @YakinId)
        THROW 50104, N'Bu kişi zaten yakın listesinde.', 1;

    INSERT INTO dbo.HastaYakin (HastaId, YakinKullaniciId, Iliski, OnayYetkisiVarMi, IlacEklemeYetkisiVarMi,
                                YakinYonetimYetkisiVarMi, BildirimAlirMi, EkleyenKullaniciId)
    VALUES (@HastaId, @YakinId, @Iliski, @OnayYetkisi, @IlacEklemeYetkisi, @YakinYonetimYetkisi, @BildirimAlir, @IslemYapanKullaniciId);
    SET @HastaYakinId = SCOPE_IDENTITY();

    INSERT INTO dbo.Bildirim (KullaniciId, Tur, Mesaj)
    SELECT @YakinId, 'SISTEM',
           LEFT(CONCAT(h.Ad, N' ', h.Soyad, N' sizi yakını olarak ekledi.',
                       CASE WHEN @OnayYetkisi = 1 THEN N' İlaç alımını onaylayabilirsiniz.' ELSE N'' END,
                       CASE WHEN @IlacEklemeYetkisi = 1 THEN N' İlaç ekleyebilirsiniz.' ELSE N'' END), 400)
    FROM dbo.Hasta h WHERE h.HastaId = @HastaId;
END;
GO

/* Yakın yetkilerini güncelle (NULL verilen alan değişmez). */
CREATE OR ALTER PROCEDURE dbo.sp_HastaYakinGuncelle
    @HastaId               INT,
    @IslemYapanKullaniciId INT,
    @YakinKullaniciId      INT,
    @Iliski                VARCHAR(15) = NULL,
    @OnayYetkisi           BIT = NULL,
    @IlacEklemeYetkisi     BIT = NULL,
    @YakinYonetimYetkisi   BIT = NULL,
    @BildirimAlir          BIT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Hasta WHERE HastaId = @HastaId) THROW 50100, N'Hasta bulunamadı.', 1;
    IF dbo.fn_YakinYonetimYetkisi(@HastaId, @IslemYapanKullaniciId) = 0
        THROW 50101, N'Bu hastanın yakın yetkilerini değiştirme yetkiniz yok.', 1;
    IF NOT EXISTS (SELECT 1 FROM dbo.HastaYakin WHERE HastaId = @HastaId AND YakinKullaniciId = @YakinKullaniciId)
        THROW 50105, N'Yakın bulunamadı.', 1;
    IF @Iliski IS NOT NULL AND @Iliski NOT IN ('ES','EBEVEYN','COCUK','KARDES','BAKICI','DIGER')
        THROW 50106, N'İlişki ES, EBEVEYN, COCUK, KARDES, BAKICI veya DIGER olmalıdır.', 1;

    BEGIN TRANSACTION;
    BEGIN TRY
        UPDATE dbo.HastaYakin
        SET Iliski                   = ISNULL(@Iliski, Iliski),
            OnayYetkisiVarMi         = ISNULL(@OnayYetkisi, OnayYetkisiVarMi),
            IlacEklemeYetkisiVarMi   = ISNULL(@IlacEklemeYetkisi, IlacEklemeYetkisiVarMi),
            YakinYonetimYetkisiVarMi = ISNULL(@YakinYonetimYetkisi, YakinYonetimYetkisiVarMi),
            BildirimAlirMi           = ISNULL(@BildirimAlir, BildirimAlirMi)
        WHERE HastaId = @HastaId AND YakinKullaniciId = @YakinKullaniciId;

        -- Hesapsız hastada yönetici kalmamalı; mevcut onay modu hâlâ uygulanabilir olmalı.
        IF NOT EXISTS (SELECT 1 FROM dbo.Hasta WHERE HastaId = @HastaId AND KullaniciId IS NOT NULL)
           AND NOT EXISTS (SELECT 1 FROM dbo.HastaYakin WHERE HastaId = @HastaId AND YakinYonetimYetkisiVarMi = 1)
            THROW 50107, N'Hesabı olmayan hastanın en az bir yönetici yakını (veli / vasi) kalmalıdır.', 1;
        DECLARE @Mod VARCHAR(15) = (SELECT OnayModu FROM dbo.Hasta WHERE HastaId = @HastaId);
        EXEC dbo.sp_OnayModuTutarliligiKontrol @HastaId = @HastaId, @OnayModu = @Mod;
        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        -- XACT_ABORT açıkken ret hatası işlemi commit edilemez bırakır; değişikliği ve açık işlemi geri al.
        IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

/* Yakını çıkar: yönetim yetkilisi veya yakının kendisi (listeden ayrılma). DELETE, sahiplik zinciriyle
   rol_uygulama'nın DENY DELETE'ine takılmadan yalnız bu yordamla yapılır. */
CREATE OR ALTER PROCEDURE dbo.sp_HastaYakinKaldir
    @HastaId               INT,
    @IslemYapanKullaniciId INT,
    @YakinKullaniciId      INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Hasta WHERE HastaId = @HastaId) THROW 50100, N'Hasta bulunamadı.', 1;
    IF @IslemYapanKullaniciId <> @YakinKullaniciId AND dbo.fn_YakinYonetimYetkisi(@HastaId, @IslemYapanKullaniciId) = 0
        THROW 50101, N'Bu yakını listeden çıkarma yetkiniz yok.', 1;
    IF dbo.fn_AktifRolKodu(@IslemYapanKullaniciId) IS NULL THROW 50101, N'Kullanıcı aktif değil.', 1;
    IF NOT EXISTS (SELECT 1 FROM dbo.HastaYakin WHERE HastaId = @HastaId AND YakinKullaniciId = @YakinKullaniciId)
        THROW 50105, N'Yakın bulunamadı.', 1;

    BEGIN TRANSACTION;
    BEGIN TRY
        DELETE FROM dbo.HastaYakin WHERE HastaId = @HastaId AND YakinKullaniciId = @YakinKullaniciId;

        IF NOT EXISTS (SELECT 1 FROM dbo.Hasta WHERE HastaId = @HastaId AND KullaniciId IS NOT NULL)
           AND NOT EXISTS (SELECT 1 FROM dbo.HastaYakin WHERE HastaId = @HastaId AND YakinYonetimYetkisiVarMi = 1)
            THROW 50107, N'Hesabı olmayan hastanın son yönetici yakını (veli / vasi) çıkarılamaz.', 1;
        DECLARE @Mod VARCHAR(15) = (SELECT OnayModu FROM dbo.Hasta WHERE HastaId = @HastaId);
        EXEC dbo.sp_OnayModuTutarliligiKontrol @HastaId = @HastaId, @OnayModu = @Mod;
        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        -- XACT_ABORT açıkken ret hatası işlemi commit edilemez bırakır; silinen yakını ve açık işlemi geri al.
        IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

/* Onay modunu değiştir (kim "içti" işaretler). */
CREATE OR ALTER PROCEDURE dbo.sp_HastaOnayModuGuncelle
    @HastaId               INT,
    @IslemYapanKullaniciId INT,
    @OnayModu              VARCHAR(15)
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT EXISTS (SELECT 1 FROM dbo.Hasta WHERE HastaId = @HastaId) THROW 50100, N'Hasta bulunamadı.', 1;
    IF dbo.fn_YakinYonetimYetkisi(@HastaId, @IslemYapanKullaniciId) = 0
        THROW 50101, N'Bu hastanın onay modunu değiştirme yetkiniz yok.', 1;
    EXEC dbo.sp_OnayModuTutarliligiKontrol @HastaId = @HastaId, @OnayModu = @OnayModu;
    UPDATE dbo.Hasta SET OnayModu = @OnayModu WHERE HastaId = @HastaId;
END;
GO

/* Hasta veya ilaç ekleme yetkili yakın, hastaya (doktor reçetesi olmadan) ilaç ekler.
   Reçete DoktorId = NULL, RaporluMu = 0 ve EkleyenKullaniciId ile işaretlenir; doz planı hemen üretilir.
   @Saatler: 'SS:DD' değerlerinin virgüllü listesi, sayısı @GunlukDozSayisi'na eşit olmalı. */
CREATE OR ALTER PROCEDURE dbo.sp_KendiIlacimiEkle
    @HastaId               INT,
    @IslemYapanKullaniciId INT,
    @IlacId                INT,
    @DozMiktari            DECIMAL(5,2),
    @GunlukDozSayisi       TINYINT,
    @Saatler               VARCHAR(60),
    @BaslangicTarihi       DATE,
    @BitisTarihi           DATE,
    @ToplamAdet            INT,
    @KritikStokAdet        INT = 5,
    @MinDozAraligiDk       SMALLINT = NULL,
    @Notlar                NVARCHAR(500) = NULL,
    @ReceteId              INT = NULL OUTPUT,
    @ReceteKalemId         INT = NULL OUTPUT,
    @EklenenDoz            INT = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Hasta WHERE HastaId = @HastaId) THROW 50100, N'Hasta bulunamadı.', 1;
    IF dbo.fn_IlacEklemeYetkisi(@HastaId, @IslemYapanKullaniciId) = 0
        THROW 50101, N'Bu hastaya ilaç ekleme yetkiniz yok.', 1;
    IF NOT EXISTS (SELECT 1 FROM dbo.Ilac WHERE IlacId = @IlacId AND AktifMi = 1)
        THROW 50108, N'İlaç bulunamadı veya piyasada değil.', 1;
    IF @BitisTarihi < @BaslangicTarihi OR DATEDIFF(DAY, @BaslangicTarihi, @BitisTarihi) > 366
        THROW 50109, N'Bitiş tarihi başlangıçtan önce olamaz ve tedavi en fazla 1 yıl olabilir.', 1;
    IF @BaslangicTarihi < DATEADD(DAY, -1, CAST(SYSDATETIME() AS DATE))
        THROW 50109, N'Başlangıç tarihi en erken dün olabilir.', 1;

    -- IDENTITY değerleri INSERT ... SELECT ... ORDER BY sırasıyla verilir: Sira = saat sırası.
    DECLARE @Saat TABLE (Sira TINYINT IDENTITY(1,1), Saat TIME(0) NULL);
    INSERT INTO @Saat (Saat)
    SELECT TRY_CAST(LTRIM(RTRIM(value)) AS TIME(0)) FROM STRING_SPLIT(@Saatler, ',')
    ORDER BY TRY_CAST(LTRIM(RTRIM(value)) AS TIME(0));
    IF EXISTS (SELECT 1 FROM @Saat WHERE Saat IS NULL)
       OR (SELECT COUNT(*) FROM @Saat) <> @GunlukDozSayisi
       OR (SELECT COUNT(DISTINCT Saat) FROM @Saat) <> @GunlukDozSayisi
        THROW 50109, N'Doz saatleri SS:DD biçiminde, birbirinden farklı ve günlük doz sayısı kadar olmalıdır.', 1;

    -- Güvenli aralık verilmediyse: tek dozda 12 saat, çoklu dozda ardışık iki doz arasındaki en kısa süre.
    IF @MinDozAraligiDk IS NULL
    BEGIN
        IF @GunlukDozSayisi = 1
            SET @MinDozAraligiDk = 720;
        ELSE
            SELECT @MinDozAraligiDk = MIN(DATEDIFF(MINUTE, a.Saat, b.Saat))
            FROM @Saat a JOIN @Saat b ON b.Sira = a.Sira + 1;
    END;
    SET @MinDozAraligiDk = CASE WHEN @MinDozAraligiDk < 30 THEN 30 WHEN @MinDozAraligiDk > 1440 THEN 1440 ELSE @MinDozAraligiDk END;

    BEGIN TRANSACTION;
        INSERT INTO dbo.Recete (HastaId, DoktorId, ReceteTarihi, RaporluMu, Notlar, EkleyenKullaniciId)
        VALUES (@HastaId, NULL, CAST(SYSDATETIME() AS DATE), 0,
                ISNULL(@Notlar, N'Hasta / yakını tarafından eklendi (reçetesiz kayıt).'), @IslemYapanKullaniciId);
        SET @ReceteId = SCOPE_IDENTITY();

        INSERT INTO dbo.ReceteKalem (ReceteId, IlacId, DozMiktari, GunlukDozSayisi, MinDozAraligiDk,
                                     BaslangicTarihi, BitisTarihi, ToplamAdet, KalanAdet, KritikStokAdet)
        VALUES (@ReceteId, @IlacId, @DozMiktari, @GunlukDozSayisi, @MinDozAraligiDk,
                @BaslangicTarihi, @BitisTarihi, @ToplamAdet, @ToplamAdet, @KritikStokAdet);
        SET @ReceteKalemId = SCOPE_IDENTITY();

        INSERT INTO dbo.ReceteKalemSaat (ReceteKalemId, Sira, Saat)
        SELECT @ReceteKalemId, Sira, Saat FROM @Saat;

        EXEC dbo.sp_DozPlaniOlustur @ReceteKalemId = @ReceteKalemId, @EklenenSayisi = @EklenenDoz OUTPUT;

        -- Ekleyen dışındaki alıcılara (hasta + bildirim alan yakınlar) haber ver.
        INSERT INTO dbo.Bildirim (KullaniciId, Tur, Mesaj)
        SELECT a.KullaniciId, 'SISTEM',
               LEFT(CONCAT(CASE WHEN a.KendisiMi = 1 THEN N'' ELSE h.Ad + N' ' + h.Soyad + N' - ' END,
                           e.Ad, N' ', e.Soyad, N' ilaç ekledi: ', i.Ad, N', günde ', @GunlukDozSayisi, N' kez (',
                           REPLACE(@Saatler, ' ', ''), N').'), 400)
        FROM dbo.fn_HastaBildirimAlicilari(@HastaId) a
        CROSS JOIN dbo.Hasta h
        CROSS JOIN dbo.Kullanici e
        CROSS JOIN dbo.Ilac i
        WHERE h.HastaId = @HastaId AND e.KullaniciId = @IslemYapanKullaniciId AND i.IlacId = @IlacId
          AND a.KullaniciId <> @IslemYapanKullaniciId;
    COMMIT TRANSACTION;
END;
GO

/* =====================================================================
   B) ÇOCUK AŞI TAKVİMİ - Ulusal Çocukluk Dönemi Aşılama Takvimi (2026)
   ===================================================================== */

IF COL_LENGTH('dbo.AsiTanim', 'DozEtiketi') IS NULL
    ALTER TABLE dbo.AsiTanim ADD DozEtiketi NVARCHAR(10) NULL;
IF COL_LENGTH('dbo.AsiTanim', 'AktifMi') IS NULL
    ALTER TABLE dbo.AsiTanim ADD AktifMi BIT NOT NULL CONSTRAINT DF_AsiTanim_AktifMi DEFAULT (1);
IF COL_LENGTH('dbo.AsiTanim', 'TakvimSurumu') IS NULL
    ALTER TABLE dbo.AsiTanim ADD TakvimSurumu VARCHAR(10) NULL;
IF COL_LENGTH('dbo.AsiTanim', 'Aciklama') IS NULL
    ALTER TABLE dbo.AsiTanim ADD Aciklama NVARCHAR(200) NULL;
IF COL_LENGTH('dbo.AsiKaydi', 'IsaretleyenKullaniciId') IS NULL
    ALTER TABLE dbo.AsiKaydi ADD IsaretleyenKullaniciId INT NULL
        CONSTRAINT FK_AsiKaydi_Isaretleyen REFERENCES dbo.Kullanici(KullaniciId);
GO

/* Takvim (PDF: "Ulusal Çocukluk Dönemi Aşılama Takvimi (2026*)", *1 Eylül 2026 itibarıyla güncellenmiştir):
     Hep-B              doğum I
     BCG                2. ay sonu I
     KPA                2. ay I, 4. ay II, 12. ay RAPEL
     DaBT-İPA-Hib-HepB  2. ay I, 4. ay II, 6. ay III, 18. ay RAPEL   (6'lı karma)
     OPA                6. ay I, 18. ay II
     Suçiçeği           12. ay I, 48. ay II
     KKK                9. ay EK DOZ, 12. ay I, 48. ay II
     Hep-A              18. ay I, 24. ay II
     DaBT-İPA           48. ay RAPEL
     Td                 13 yaş (156. ay) RAPEL                                                       */
DECLARE @Takvim TABLE (Kod VARCHAR(20), Ad NVARCHAR(120), DozSirasi TINYINT, OnerilenAy SMALLINT,
                       DozEtiketi NVARCHAR(10), Aciklama NVARCHAR(200));
INSERT INTO @Takvim VALUES
 ('HEPB',              N'Hepatit B',                                           1,   0, N'I',      N'Doğumda'),
 ('BCG',               N'BCG (Verem)',                                         1,   2, N'I',      N'2. ay sonu'),
 ('KPA',               N'Konjuge Pnömokok',                                    1,   2, N'I',      N'2. ay sonu'),
 ('KPA',               N'Konjuge Pnömokok',                                    2,   4, N'II',     N'4. ay sonu'),
 ('KPA',               N'Konjuge Pnömokok',                                    3,  12, N'RAPEL',  N'12. ay sonu pekiştirme'),
 ('DABT-IPA-HIB-HEPB', N'6''lı Karma (DaBT-İPA-Hib-HepB)',                     1,   2, N'I',      N'2. ay sonu'),
 ('DABT-IPA-HIB-HEPB', N'6''lı Karma (DaBT-İPA-Hib-HepB)',                     2,   4, N'II',     N'4. ay sonu'),
 ('DABT-IPA-HIB-HEPB', N'6''lı Karma (DaBT-İPA-Hib-HepB)',                     3,   6, N'III',    N'6. ay sonu'),
 ('DABT-IPA-HIB-HEPB', N'6''lı Karma (DaBT-İPA-Hib-HepB)',                     4,  18, N'RAPEL',  N'18. ay sonu pekiştirme'),
 ('OPA',               N'Oral Polio',                                          1,   6, N'I',      N'6. ay sonu'),
 ('OPA',               N'Oral Polio',                                          2,  18, N'II',     N'18. ay sonu'),
 ('VAR',               N'Suçiçeği',                                            1,  12, N'I',      N'12. ay sonu'),
 ('VAR',               N'Suçiçeği',                                            2,  48, N'II',     N'48. ay'),
 ('KKK',               N'Kızamık-Kızamıkçık-Kabakulak',                        1,   9, N'EK DOZ',  N'9. ay sonu ek doz'),
 ('KKK',               N'Kızamık-Kızamıkçık-Kabakulak',                        2,  12, N'I',      N'12. ay sonu'),
 ('KKK',               N'Kızamık-Kızamıkçık-Kabakulak',                        3,  48, N'II',     N'48. ay'),
 ('HEPA',              N'Hepatit A',                                           1,  18, N'I',      N'18. ay sonu'),
 ('HEPA',              N'Hepatit A',                                           2,  24, N'II',     N'24. ay sonu'),
 ('DABT-IPA',          N'4''lü Karma (DaBT-İPA)',                              1,  48, N'RAPEL',  N'48. ay pekiştirme'),
 ('TD',                N'Erişkin Tetanoz-Difteri (Td)',                        1, 156, N'RAPEL',  N'13 yaş pekiştirme');

MERGE dbo.AsiTanim AS h
USING @Takvim AS k ON h.Kod = k.Kod AND h.DozSirasi = k.DozSirasi
WHEN MATCHED AND (h.Ad <> k.Ad OR h.OnerilenAy <> k.OnerilenAy OR ISNULL(h.DozEtiketi, N'') <> k.DozEtiketi
                  OR h.AktifMi = 0 OR ISNULL(h.TakvimSurumu, '') <> '2026' OR ISNULL(h.Aciklama, N'') <> k.Aciklama)
    THEN UPDATE SET Ad = k.Ad, OnerilenAy = k.OnerilenAy, DozEtiketi = k.DozEtiketi, AktifMi = 1,
                    TakvimSurumu = '2026', Aciklama = k.Aciklama, ZorunluMu = 1
WHEN NOT MATCHED BY TARGET
    THEN INSERT (Kod, Ad, DozSirasi, OnerilenAy, ZorunluMu, DozEtiketi, AktifMi, TakvimSurumu, Aciklama)
         VALUES (k.Kod, k.Ad, k.DozSirasi, k.OnerilenAy, 1, k.DozEtiketi, 1, '2026', k.Aciklama)
WHEN NOT MATCHED BY SOURCE AND h.AktifMi = 1
    THEN UPDATE SET AktifMi = 0;
GO

/* B-3) 2026 takviminde olmayan (pasif) tanımların UYGULANMAMIŞ plan satırları kaldırılır; uygulanmış
   aşılar geçmiş olarak kalır. Bu satırlara bağlı bildirimlerin bağı koparılır (FK). */
UPDATE b SET AsiKaydiId = NULL
FROM dbo.Bildirim b
JOIN dbo.AsiKaydi a ON a.AsiKaydiId = b.AsiKaydiId
JOIN dbo.AsiTanim t ON t.AsiTanimId = a.AsiTanimId
WHERE t.AktifMi = 0 AND a.Durum <> 'UYGULANDI';

DELETE a
FROM dbo.AsiKaydi a
JOIN dbo.AsiTanim t ON t.AsiTanimId = a.AsiTanimId
WHERE t.AktifMi = 0 AND a.Durum <> 'UYGULANDI';
GO

/* Takvim üretimi yalnız aktif (2026) tanımlarla; planlanan tarih = doğum + önerilen ay. */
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
    WHERE t.AktifMi = 1
      AND NOT EXISTS (SELECT 1 FROM dbo.AsiKaydi a WHERE a.HastaId = @HastaId AND a.AsiTanimId = t.AsiTanimId);
    SET @EklenenSayisi = @@ROWCOUNT;

    /* Önerilen ayı 2026 takviminde değişen ve henüz uygulanmamış kayıtların planlanan tarihini
       doğum tarihi + önerilen aya hizala. Uygulanmış kayıtların tarihi değiştirilmez. */
    UPDATE a
    SET PlanlananTarih = DATEADD(MONTH, t.OnerilenAy, @Dogum),
        Durum = CASE
                  WHEN a.Durum = 'ATLANDI' THEN a.Durum
                  WHEN DATEADD(MONTH, t.OnerilenAy, @Dogum) < CAST(SYSDATETIME() AS DATE) THEN 'GECIKTI'
                  ELSE 'PLANLANDI'
                END
    FROM dbo.AsiKaydi a
    JOIN dbo.AsiTanim t ON t.AsiTanimId = a.AsiTanimId
    WHERE a.HastaId = @HastaId
      AND t.AktifMi = 1
      AND a.Durum IN ('PLANLANDI', 'GECIKTI', 'ATLANDI')
      AND a.PlanlananTarih <> DATEADD(MONTH, t.OnerilenAy, @Dogum);

    UPDATE dbo.AsiKaydi SET Durum = 'GECIKTI'
    WHERE HastaId = @HastaId AND Durum = 'PLANLANDI' AND PlanlananTarih < CAST(SYSDATETIME() AS DATE);
END;
GO

/* Mevcut hastaların takvimini 2026 tanımları ve planlanan tarihlerle güncelle. */
DECLARE @HastaId INT, @Eklenen INT;
DECLARE hasta_imleci CURSOR LOCAL FAST_FORWARD FOR
    SELECT DISTINCT HastaId FROM dbo.AsiKaydi;
OPEN hasta_imleci;
FETCH NEXT FROM hasta_imleci INTO @HastaId;
WHILE @@FETCH_STATUS = 0
BEGIN
    EXEC dbo.sp_AsiTakvimiOlustur @HastaId = @HastaId, @EklenenSayisi = @Eklenen OUTPUT;
    FETCH NEXT FROM hasta_imleci INTO @HastaId;
END;
CLOSE hasta_imleci;
DEALLOCATE hasta_imleci;
GO

/* Aşı takvim görünümü: doz etiketi ve kalan gün eklenir (vw_AsiTakvimiDurum'un genişletilmiş hâli). */
CREATE OR ALTER VIEW dbo.vw_AsiTakvimiDetay
AS
SELECT a.AsiKaydiId, a.HastaId, h.Ad + N' ' + h.Soyad AS CocukAdSoyad, h.DogumTarihi,
       t.AsiTanimId, t.Kod AS AsiKod, t.Ad AS AsiAd, t.DozSirasi, t.DozEtiketi, t.OnerilenAy, t.Aciklama,
       a.PlanlananTarih, a.UygulananTarih, a.UygulayanKurum, a.Durum,
       DATEDIFF(DAY, CAST(SYSDATETIME() AS DATE), a.PlanlananTarih) AS KalanGun,
       CASE WHEN a.Durum = 'UYGULANDI' THEN 'YAPILDI'
            WHEN a.Durum = 'ATLANDI'   THEN 'ATLANDI'
            WHEN a.PlanlananTarih < CAST(SYSDATETIME() AS DATE) THEN 'GECIKTI'
            WHEN a.PlanlananTarih <= DATEADD(DAY, 14, CAST(SYSDATETIME() AS DATE)) THEN 'YAKLASIYOR'
            ELSE 'PLANLANDI' END AS TakipDurumu
FROM dbo.AsiKaydi a
JOIN dbo.AsiTanim t ON t.AsiTanimId = a.AsiTanimId
JOIN dbo.Hasta h    ON h.HastaId = a.HastaId;
GO

/* Aşı kaydını kim işaretler: ADMIN, hastanın kendisi, onay yetkili yakın (veli), hastaya reçete yazmış doktor. */
CREATE OR ALTER FUNCTION dbo.fn_AsiYazmaYetkisi (@HastaId INT, @KullaniciId INT)
RETURNS BIT
AS
BEGIN
    DECLARE @Rol VARCHAR(20) = dbo.fn_AktifRolKodu(@KullaniciId);
    IF @Rol IS NULL RETURN 0;
    IF @Rol = 'ADMIN' RETURN 1;
    IF EXISTS (SELECT 1 FROM dbo.Hasta WHERE HastaId = @HastaId AND KullaniciId = @KullaniciId) RETURN 1;
    IF EXISTS (SELECT 1 FROM dbo.HastaYakin WHERE HastaId = @HastaId AND YakinKullaniciId = @KullaniciId
                                              AND OnayYetkisiVarMi = 1) RETURN 1;
    IF @Rol = 'DOKTOR' AND EXISTS (SELECT 1 FROM dbo.Recete rc JOIN dbo.Doktor d ON d.DoktorId = rc.DoktorId
                                   WHERE rc.HastaId = @HastaId AND d.KullaniciId = @KullaniciId) RETURN 1;
    RETURN 0;
END;
GO

CREATE OR ALTER PROCEDURE dbo.sp_AsiUygulandiIsaretle
    @AsiKaydiId     INT,
    @KullaniciId    INT,
    @UygulananTarih DATE,
    @UygulayanKurum NVARCHAR(120) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @HastaId INT, @Dogum DATE, @Durum VARCHAR(10);
    SELECT @HastaId = a.HastaId, @Dogum = h.DogumTarihi, @Durum = a.Durum
    FROM dbo.AsiKaydi a JOIN dbo.Hasta h ON h.HastaId = a.HastaId
    WHERE a.AsiKaydiId = @AsiKaydiId;

    IF @HastaId IS NULL THROW 50110, N'Aşı kaydı bulunamadı.', 1;
    IF dbo.fn_AsiYazmaYetkisi(@HastaId, @KullaniciId) = 0 THROW 50111, N'Bu aşı kaydını değiştirme yetkiniz yok.', 1;
    IF @UygulananTarih > CAST(SYSDATETIME() AS DATE) THROW 50112, N'Uygulama tarihi ileri bir tarih olamaz.', 1;
    IF @UygulananTarih < @Dogum THROW 50112, N'Uygulama tarihi doğum tarihinden önce olamaz.', 1;
    IF @Durum = 'UYGULANDI' THROW 50113, N'Bu aşı zaten uygulandı olarak işaretli.', 1;

    UPDATE dbo.AsiKaydi
    SET Durum = 'UYGULANDI', UygulananTarih = @UygulananTarih,
        UygulayanKurum = NULLIF(LTRIM(RTRIM(@UygulayanKurum)), N''), IsaretleyenKullaniciId = @KullaniciId
    WHERE AsiKaydiId = @AsiKaydiId;
END;
GO

/* Yanlış işaretlemeyi geri al: tarihe göre PLANLANDI / GECIKTI olur. */
CREATE OR ALTER PROCEDURE dbo.sp_AsiGeriAl
    @AsiKaydiId  INT,
    @KullaniciId INT
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @HastaId INT, @Durum VARCHAR(10);
    SELECT @HastaId = HastaId, @Durum = Durum FROM dbo.AsiKaydi WHERE AsiKaydiId = @AsiKaydiId;
    IF @HastaId IS NULL THROW 50110, N'Aşı kaydı bulunamadı.', 1;
    IF dbo.fn_AsiYazmaYetkisi(@HastaId, @KullaniciId) = 0 THROW 50111, N'Bu aşı kaydını değiştirme yetkiniz yok.', 1;
    IF @Durum NOT IN ('UYGULANDI','ATLANDI') THROW 50113, N'Yalnız uygulandı veya atlandı işaretli aşı geri alınabilir.', 1;

    UPDATE dbo.AsiKaydi
    SET Durum = CASE WHEN PlanlananTarih < CAST(SYSDATETIME() AS DATE) THEN 'GECIKTI' ELSE 'PLANLANDI' END,
        UygulananTarih = NULL, UygulayanKurum = NULL, IsaretleyenKullaniciId = @KullaniciId
    WHERE AsiKaydiId = @AsiKaydiId;
END;
GO

/* Aşı hatırlatmaları (zamanlayıcı günde birkaç kez çağırır; aynı gün aynı aşı için aynı kişiye tekrar üretmez).
   7 / 1 / 0 gün kala ve 1 / 7 / 30 gün gecikmede; alıcılar hasta (hesabı varsa) + bildirim alan yakınlar (veli). */
CREATE OR ALTER PROCEDURE dbo.sp_AsiBildirimleriUret
    @Bugun          DATE = NULL,
    @BildirimSayisi INT = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    SET @Bugun = ISNULL(@Bugun, CAST(SYSDATETIME() AS DATE));
    SET @BildirimSayisi = 0;
    DECLARE @Kilit INT;

    BEGIN TRANSACTION;
    EXEC @Kilit = sys.sp_getapplock @Resource = N'eilac.asi_bildirim', @LockMode = 'Exclusive',
                                    @LockOwner = 'Transaction', @LockTimeout = 10000;
    IF @Kilit < 0
    BEGIN
        COMMIT TRANSACTION;
        RETURN;
    END;

    UPDATE dbo.AsiKaydi SET Durum = 'GECIKTI'
    WHERE Durum = 'PLANLANDI' AND PlanlananTarih < @Bugun;

    INSERT INTO dbo.Bildirim (KullaniciId, AsiKaydiId, Tur, Mesaj)
    SELECT x.KullaniciId, x.AsiKaydiId, 'ASI', LEFT(x.Mesaj, 400)
    FROM (
        SELECT al.KullaniciId, a.AsiKaydiId,
               CONCAT(CASE WHEN al.KendisiMi = 1 THEN N'' ELSE h.Ad + N' ' + h.Soyad + N' - ' END,
                      t.Ad, N' (', ISNULL(t.DozEtiketi, CAST(t.DozSirasi AS NVARCHAR(3))), N') aşısı ',
                      CASE WHEN g.Fark = 0 THEN N'bugün.'
                           WHEN g.Fark > 0 THEN CONCAT(g.Fark, N' gün sonra (', CONVERT(VARCHAR(10), a.PlanlananTarih, 104), N').')
                           ELSE CONCAT(-g.Fark, N' gündür gecikmede (planlanan ', CONVERT(VARCHAR(10), a.PlanlananTarih, 104),
                                       N'). Aile sağlığı merkezinize başvurun.') END) AS Mesaj
        FROM dbo.AsiKaydi a
        JOIN dbo.AsiTanim t ON t.AsiTanimId = a.AsiTanimId
        JOIN dbo.Hasta h    ON h.HastaId = a.HastaId
        CROSS APPLY (SELECT DATEDIFF(DAY, @Bugun, a.PlanlananTarih) AS Fark) g
        CROSS APPLY dbo.fn_HastaBildirimAlicilari(a.HastaId) al
        WHERE a.Durum IN ('PLANLANDI','GECIKTI') AND t.AktifMi = 1
          AND g.Fark IN (7, 1, 0, -1, -7, -30)
    ) x
    WHERE NOT EXISTS (SELECT 1 FROM dbo.Bildirim b
                      WHERE b.KullaniciId = x.KullaniciId AND b.AsiKaydiId = x.AsiKaydiId AND b.Tur = 'ASI'
                        AND b.OlusturmaZamani >= CAST(CAST(SYSDATETIME() AS DATE) AS DATETIME2(0)));
    SET @BildirimSayisi = @@ROWCOUNT;

    COMMIT TRANSACTION;
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Bildirim_Asi' AND object_id = OBJECT_ID(N'dbo.Bildirim'))
    CREATE NONCLUSTERED INDEX IX_Bildirim_Asi ON dbo.Bildirim (AsiKaydiId, KullaniciId, OlusturmaZamani) WHERE AsiKaydiId IS NOT NULL;
GO

/* =====================================================================
   C) İLAÇ TANIMA + AI PROSPEKTÜS ÖZETİ
   ===================================================================== */

/* Resmi kullanma talimatı (KT) / kısa ürün bilgisi (KÜB) metni. Kaynak: TİTCK KÜB/KT sorgulama.
   Yalnız ADMIN yükler (services/ilac-tanima /yonetim). AI özeti yalnız bu metinden ve dbo.Prospektus'tan üretilir. */
IF OBJECT_ID(N'dbo.ProspektusBelge', N'U') IS NULL
CREATE TABLE dbo.ProspektusBelge (
    IlacId              INT            NOT NULL CONSTRAINT PK_ProspektusBelge PRIMARY KEY
                                       CONSTRAINT FK_ProspektusBelge_Ilac REFERENCES dbo.Ilac(IlacId) ON DELETE CASCADE,
    BelgeTuru           VARCHAR(3)     NOT NULL CONSTRAINT DF_ProspektusBelge_Tur DEFAULT ('KT'),
    KaynakUrl           NVARCHAR(400)  NULL,
    BelgeTarihi         DATE           NULL,
    Metin               NVARCHAR(MAX)  NOT NULL,
    MetinSha256         CHAR(64)       NOT NULL,
    YukleyenKullaniciId INT            NULL CONSTRAINT FK_ProspektusBelge_Yukleyen REFERENCES dbo.Kullanici(KullaniciId),
    YuklemeZamani       DATETIME2(0)   NOT NULL CONSTRAINT DF_ProspektusBelge_Zaman DEFAULT (SYSDATETIME()),
    CONSTRAINT CK_ProspektusBelge_Tur   CHECK (BelgeTuru IN ('KT','KUB')),
    CONSTRAINT CK_ProspektusBelge_Metin CHECK (LEN(Metin) >= 50),
    CONSTRAINT CK_ProspektusBelge_Sha   CHECK (MetinSha256 NOT LIKE '%[^0-9a-f]%' AND LEN(MetinSha256) = 64)
);
GO

/* Üretilmiş AI özetlerinin önbelleği: aynı kaynak metin + model için tekrar üretilmez. */
IF OBJECT_ID(N'dbo.ProspektusOzet', N'U') IS NULL
CREATE TABLE dbo.ProspektusOzet (
    OzetId           BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_ProspektusOzet PRIMARY KEY,
    IlacId           INT            NOT NULL CONSTRAINT FK_ProspektusOzet_Ilac REFERENCES dbo.Ilac(IlacId) ON DELETE CASCADE,
    KaynakSha256     CHAR(64)       NOT NULL,
    Model            VARCHAR(60)    NOT NULL,
    OzetJson         NVARCHAR(MAX)  NOT NULL,
    OlusturmaZamani  DATETIME2(0)   NOT NULL CONSTRAINT DF_ProspektusOzet_Zaman DEFAULT (SYSDATETIME()),
    CONSTRAINT UQ_ProspektusOzet UNIQUE (IlacId, KaynakSha256, Model),
    CONSTRAINT CK_ProspektusOzet_Json CHECK (ISJSON(OzetJson) = 1)
);
GO

/* Tanıma denetim kaydı (kim, hangi yöntemle, ne buldu). Görsel saklanmaz. */
IF OBJECT_ID(N'dbo.IlacTanimaLog', N'U') IS NULL
CREATE TABLE dbo.IlacTanimaLog (
    TanimaId         BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_IlacTanimaLog PRIMARY KEY,
    KullaniciId      INT            NOT NULL CONSTRAINT FK_IlacTanimaLog_Kullanici REFERENCES dbo.Kullanici(KullaniciId),
    Yontem           VARCHAR(10)    NOT NULL,
    OkunanDeger      NVARCHAR(80)   NULL,
    IlacId           INT            NULL CONSTRAINT FK_IlacTanimaLog_Ilac REFERENCES dbo.Ilac(IlacId),
    Basarili         BIT            NOT NULL,
    KorelasyonId     VARCHAR(64)    NULL,
    OlusturmaZamani  DATETIME2(0)   NOT NULL CONSTRAINT DF_IlacTanimaLog_Zaman DEFAULT (SYSDATETIME()),
    CONSTRAINT CK_IlacTanimaLog_Yontem CHECK (Yontem IN ('BARKOD','KAREKOD','GORSEL','AD'))
);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_IlacTanimaLog_Kullanici' AND object_id = OBJECT_ID(N'dbo.IlacTanimaLog'))
    CREATE NONCLUSTERED INDEX IX_IlacTanimaLog_Kullanici ON dbo.IlacTanimaLog (KullaniciId, OlusturmaZamani DESC) INCLUDE (IlacId, Yontem);
GO

/* Denetim kaydı değiştirilemez (yalnız ekleme). */
DENY UPDATE ON dbo.IlacTanimaLog TO rol_uygulama;
GO

/* Resmi belgeyi yükle / güncelle (ADMIN). Belge değişince eski özetler önbellekte kalır ama kullanılmaz
   (anahtar kaynak SHA-256'dır). */
CREATE OR ALTER PROCEDURE dbo.sp_ProspektusBelgeKaydet
    @IlacId       INT,
    @KullaniciId  INT,
    @BelgeTuru    VARCHAR(3),
    @KaynakUrl    NVARCHAR(400) = NULL,
    @BelgeTarihi  DATE = NULL,
    @Metin        NVARCHAR(MAX),
    @MetinSha256  CHAR(64)
AS
BEGIN
    SET NOCOUNT ON;
    IF ISNULL(dbo.fn_AktifRolKodu(@KullaniciId), '') <> 'ADMIN' THROW 50120, N'Resmi prospektüs belgesini yalnız ADMIN yükleyebilir.', 1;
    IF NOT EXISTS (SELECT 1 FROM dbo.Ilac WHERE IlacId = @IlacId) THROW 50121, N'İlaç bulunamadı.', 1;
    IF @BelgeTuru NOT IN ('KT','KUB') THROW 50122, N'Belge türü KT veya KUB olmalıdır.', 1;
    IF LEN(@Metin) < 50 THROW 50122, N'Belge metni çok kısa.', 1;

    MERGE dbo.ProspektusBelge AS h
    USING (SELECT @IlacId AS IlacId) AS k ON h.IlacId = k.IlacId
    WHEN MATCHED THEN UPDATE SET BelgeTuru = @BelgeTuru, KaynakUrl = @KaynakUrl, BelgeTarihi = @BelgeTarihi,
                                 Metin = @Metin, MetinSha256 = @MetinSha256, YukleyenKullaniciId = @KullaniciId,
                                 YuklemeZamani = SYSDATETIME()
    WHEN NOT MATCHED THEN INSERT (IlacId, BelgeTuru, KaynakUrl, BelgeTarihi, Metin, MetinSha256, YukleyenKullaniciId)
                          VALUES (@IlacId, @BelgeTuru, @KaynakUrl, @BelgeTarihi, @Metin, @MetinSha256, @KullaniciId);
END;
GO

PRINT N'16_yakin_asi_ilac_tanima.sql: yakın matrisi, 2026 aşı takvimi ve ilaç tanıma nesneleri hazır.';
GO
