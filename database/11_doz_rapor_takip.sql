/* =====================================================================
   e-İlaç | 11 - Akıllı Doz Hatırlatıcı + Raporlu İlaç ve Doktor Takibi (Osman)
   01-08'deki tablolara dokunmaz; yalnız UDF / SP / indeks ekler. Tekrar çalıştırılabilir.

   Erişim ve alıcılar
     fn_HastaErisimVarMi        : hasta verisini kim görebilir (hasta, yakın, reçeteyi yazan doktor, ADMIN)
     fn_ReceteYetkiSeviyesi     : reçete üzerinde yazma yetkisi (2 = doktor/ADMIN, 1 = hasta/onay yetkili yakın)
     fn_HastaBildirimAlicilari  : hasta + bildirim alan yakınlar
     fn_DozMetni                : "1 tablet", "5 ml" gibi doz metni

   Akıllı Doz Hatırlatıcı ve Geç Doz Kaydırma   (geç dozda kaydırma: 05 / sp_DozAlimKaydet)
     sp_DozHatirlatmalariUret   : zamanı gelen doza ilk hatırlatma (aç/tok bilgisiyle), tekrar üretmez
     sp_DozErtele               : "sonra hatırlat" (5-120 dk, toplam üst sınır, sonraki dozu geçemez)
     (tekrarlayan uyarı ve KACIRILDI: 05 / sp_KacirilanDozlariIsle)

   Raporlu İlaç ve Doktor Takibi
     fn_RaporluIlacTakip        : rapor bitişi, kalan adet, yeterlilik günü, kontrol durumu (ilaç satırı bazında)
     fn_DoktorRaporluHastalar   : doktorun raporlu hastaları (doktor paneli)
     sp_ReceteKontrolGuncelle   : kontrol tarihini planla
     sp_RaporUzat               : raporu uzat, rapora bağlı ilaçların doz planını tamamla
     sp_RaporKontrolBildirimleriUret : rapor bitişi / kontrol / "ilaç rapordan önce bitecek" bildirimleri

   Hata numaraları: 50050-50069 (05'teki 50020-50023 doz hataları aynen kullanılır).
   ===================================================================== */
USE EIlacDB;
GO

/* ---------- Erişim ve alıcı yardımcıları ---------- */

/* Hasta verisini (dozlar, rapor, kontrol) görebilir mi?
   Pasif kullanıcı hiçbir şeyi göremez. ADMIN hepsini görür. */
CREATE OR ALTER FUNCTION dbo.fn_HastaErisimVarMi (@HastaId INT, @KullaniciId INT)
RETURNS BIT
AS
BEGIN
    IF @HastaId IS NULL OR @KullaniciId IS NULL RETURN 0;

    DECLARE @RolKod VARCHAR(20);
    SELECT @RolKod = r.Kod
    FROM dbo.Kullanici u
    JOIN dbo.Rol r ON r.RolId = u.RolId
    WHERE u.KullaniciId = @KullaniciId AND u.AktifMi = 1;

    IF @RolKod IS NULL RETURN 0;
    IF @RolKod = 'ADMIN' RETURN 1;
    IF EXISTS (SELECT 1 FROM dbo.Hasta h WHERE h.HastaId = @HastaId AND h.KullaniciId = @KullaniciId) RETURN 1;
    IF EXISTS (SELECT 1 FROM dbo.HastaYakin y WHERE y.HastaId = @HastaId AND y.YakinKullaniciId = @KullaniciId) RETURN 1;
    IF EXISTS (SELECT 1 FROM dbo.Recete rc JOIN dbo.Doktor d ON d.DoktorId = rc.DoktorId
               WHERE rc.HastaId = @HastaId AND d.KullaniciId = @KullaniciId) RETURN 1;
    RETURN 0;
END;
GO

/* Reçete üzerinde yazma yetkisi:
   2 = reçeteyi yazan doktor veya ADMIN (rapor uzatma, kontrol)
   1 = hastanın kendisi veya onay yetkili yakını (yalnız kontrol tarihi)
   0 = yetki yok */
CREATE OR ALTER FUNCTION dbo.fn_ReceteYetkiSeviyesi (@ReceteId INT, @KullaniciId INT)
RETURNS TINYINT
AS
BEGIN
    DECLARE @RolKod VARCHAR(20), @HastaId INT, @DoktorKullaniciId INT;

    SELECT @RolKod = r.Kod
    FROM dbo.Kullanici u
    JOIN dbo.Rol r ON r.RolId = u.RolId
    WHERE u.KullaniciId = @KullaniciId AND u.AktifMi = 1;
    IF @RolKod IS NULL RETURN 0;

    SELECT @HastaId = rc.HastaId, @DoktorKullaniciId = d.KullaniciId
    FROM dbo.Recete rc
    LEFT JOIN dbo.Doktor d ON d.DoktorId = rc.DoktorId
    WHERE rc.ReceteId = @ReceteId;
    IF @HastaId IS NULL RETURN 0;

    IF @RolKod = 'ADMIN' OR @DoktorKullaniciId = @KullaniciId RETURN 2;
    IF EXISTS (SELECT 1 FROM dbo.Hasta h WHERE h.HastaId = @HastaId AND h.KullaniciId = @KullaniciId) RETURN 1;
    IF EXISTS (SELECT 1 FROM dbo.HastaYakin y
               WHERE y.HastaId = @HastaId AND y.YakinKullaniciId = @KullaniciId AND y.OnayYetkisiVarMi = 1) RETURN 1;
    RETURN 0;
END;
GO

/* Hastaya ait bildirimi kimler alır: hastanın kendisi (hesabı varsa) + bildirim alan yakınlar.
   KendisiMi = 0 olan alıcıya mesajın başına hasta adı yazılır. */
CREATE OR ALTER FUNCTION dbo.fn_HastaBildirimAlicilari (@HastaId INT)
RETURNS TABLE
AS
RETURN
    SELECT h.KullaniciId, CAST(1 AS BIT) AS KendisiMi
    FROM dbo.Hasta h
    WHERE h.HastaId = @HastaId AND h.KullaniciId IS NOT NULL
    UNION
    SELECT y.YakinKullaniciId, CAST(0 AS BIT)
    FROM dbo.HastaYakin y
    JOIN dbo.Hasta h ON h.HastaId = y.HastaId
    WHERE y.HastaId = @HastaId AND y.BildirimAlirMi = 1
      AND (h.KullaniciId IS NULL OR h.KullaniciId <> y.YakinKullaniciId);
GO

/* 1.00 + TABLET -> "1 tablet", 2.50 + SURUP -> "2,5 ml" */
CREATE OR ALTER FUNCTION dbo.fn_DozMetni (@Miktar DECIMAL(5,2), @Form VARCHAR(20))
RETURNS NVARCHAR(40)
AS
BEGIN
    RETURN CONCAT(
        REPLACE(CAST(CAST(@Miktar AS FLOAT) AS NVARCHAR(20)), N'.', N','), N' ',
        CASE @Form WHEN 'TABLET' THEN N'tablet'
                   WHEN 'KAPSUL' THEN N'kapsül'
                   WHEN 'SURUP'  THEN N'ml'
                   WHEN 'DAMLA'  THEN N'damla'
                   WHEN 'KREM'   THEN N'uygulama'
                   WHEN 'SPREY'  THEN N'püskürtme'
                   ELSE N'doz' END);
END;
GO

/* Doz bildirimi tekrar kontrolü (sp_DozHatirlatmalariUret) için. */
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Bildirim_Doz' AND object_id = OBJECT_ID(N'dbo.Bildirim'))
    CREATE NONCLUSTERED INDEX IX_Bildirim_Doz ON dbo.Bildirim (DozId, Tur, OlusturmaZamani) WHERE DozId IS NOT NULL;
GO

/* =====================================================================
   AKILLI DOZ HATIRLATICI
   ===================================================================== */

/* Zamanlayıcı her dakika çağırır (services/doz).
   Planlanan saatine @OnceDakika kalmış ya da en fazla @ToleransDakika geçmiş BEKLIYOR dozlar için
   "Doz zamanı" bildirimi üretir. Aynı doz için, mevcut planlanan saatine göre daha önce bildirim
   gitmişse tekrar üretmez; doz ertelenir veya geç doz nedeniyle kaydırılırsa yeni saatte yeniden hatırlatır.
   Tolerans geçtikten sonrası (tekrarlayan uyarı, KACIRILDI) sp_KacirilanDozlariIsle'nin işidir.
   Alıcılar: hasta; hastanın hesabı yoksa veya onay modu YAKIN ise bildirim alan yakınlar da. */
CREATE OR ALTER PROCEDURE dbo.sp_DozHatirlatmalariUret
    @OnceDakika       INT = 5,
    @ToleransDakika   INT = 30,
    @HatirlatmaSayisi INT = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    SET @HatirlatmaSayisi = 0;

    IF @OnceDakika IS NULL OR @OnceDakika NOT BETWEEN 0 AND 60
        THROW 50050, N'@OnceDakika 0-60 arasında olmalıdır.', 1;
    IF @ToleransDakika IS NULL OR @ToleransDakika NOT BETWEEN 1 AND 240
        THROW 50050, N'@ToleransDakika 1-240 arasında olmalıdır.', 1;

    DECLARE @Simdi DATETIME2(0) = SYSDATETIME();
    DECLARE @Eklenen TABLE (DozId BIGINT NOT NULL);
    DECLARE @Kilit INT;

    BEGIN TRANSACTION;

    /* Aynı anda iki tur (ör. iki servis örneği) aynı bildirimi iki kez yazmasın: ikinci tur bekler,
       sonra tekrar kontrolü (NOT EXISTS) sayesinde yalnız eksik kalanları yazar. */
    EXEC @Kilit = sys.sp_getapplock @Resource = N'eilac.doz_hatirlatma', @LockMode = 'Exclusive',
                                    @LockOwner = 'Transaction', @LockTimeout = 10000;
    IF @Kilit < 0
    BEGIN
        -- Kilit alınamadı: hiçbir şey değişmedi. ROLLBACK yerine COMMIT, çünkü yordam dış bir
        -- transaction içinde çağrıldıysa (ör. 12_dogrulama) ROLLBACK onu da geri alırdı.
        COMMIT TRANSACTION;
        RETURN;
    END;

    WITH Aday AS (
        SELECT d.DozId, r.HastaId,
               CASE WHEN h.KullaniciId IS NULL OR h.OnayModu = 'YAKIN' THEN 1 ELSE 0 END AS YakinaDaGider,
               CONCAT(N'Doz zamanı (', CONVERT(CHAR(5), d.PlanlananZaman, 108), N'): ', i.Ad, N', ',
                      dbo.fn_DozMetni(k.DozMiktari, i.Form),
                      CASE p.AclikTokluk WHEN 'AC' THEN N', aç karnına' WHEN 'TOK' THEN N', tok karnına' ELSE N'' END,
                      N'.') AS Mesaj,
               h.Ad + N' ' + h.Soyad AS HastaAdSoyad
        FROM dbo.DozPlani d
        JOIN dbo.ReceteKalem k     ON k.ReceteKalemId = d.ReceteKalemId
        JOIN dbo.Recete r          ON r.ReceteId = k.ReceteId
        JOIN dbo.Hasta h           ON h.HastaId = r.HastaId
        JOIN dbo.Ilac i            ON i.IlacId = k.IlacId
        LEFT JOIN dbo.Prospektus p ON p.IlacId = i.IlacId
        WHERE d.Durum = 'BEKLIYOR'
          AND k.AktifMi = 1
          AND d.PlanlananZaman <= DATEADD(MINUTE, @OnceDakika, @Simdi)
          AND d.PlanlananZaman >  DATEADD(MINUTE, -@ToleransDakika, @Simdi)
          AND NOT EXISTS (SELECT 1 FROM dbo.Bildirim b
                          WHERE b.DozId = d.DozId AND b.Tur = 'DOZ'
                            AND b.OlusturmaZamani >= DATEADD(MINUTE, -@OnceDakika, d.PlanlananZaman))
    )
    INSERT INTO dbo.Bildirim (KullaniciId, DozId, Tur, Mesaj)
    OUTPUT inserted.DozId INTO @Eklenen (DozId)
    SELECT a.KullaniciId, x.DozId, 'DOZ',
           CASE WHEN a.KendisiMi = 1 THEN x.Mesaj ELSE CONCAT(x.HastaAdSoyad, N' - ', x.Mesaj) END
    FROM Aday x
    CROSS APPLY dbo.fn_HastaBildirimAlicilari(x.HastaId) a
    WHERE a.KendisiMi = 1 OR x.YakinaDaGider = 1;

    COMMIT TRANSACTION;

    SELECT @HatirlatmaSayisi = COUNT(DISTINCT DozId) FROM @Eklenen;
END;
GO

/* "Sonra hatırlat": bekleyen dozu @Dakika kadar erteler.
   Kurallar: yalnız dozu onaylama yetkisi olan (fn_OnayYetkisiVarMi) erteleyebilir; doz saatine en fazla 60 dk
   kala ertelenebilir; bir doz toplamda @MaxErtelemeDakika'dan fazla ertelenemez (DozKaydirmaLog, Neden=MANUEL);
   bir sonraki dozun saatine ulaşamaz. Kaydırma geçmişini trg_DozPlani_KaydirmaLog yazar. */
CREATE OR ALTER PROCEDURE dbo.sp_DozErtele
    @DozId             BIGINT,
    @KullaniciId       INT,
    @Dakika            INT = 15,
    @MaxErtelemeDakika INT = 120,
    @YeniZaman         DATETIME2(0) = NULL OUTPUT,
    @Mesaj             NVARCHAR(400) = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @Dakika IS NULL OR @Dakika NOT BETWEEN 5 AND 120
        THROW 50051, N'Erteleme süresi 5-120 dakika arasında olmalıdır.', 1;

    DECLARE @Simdi DATETIME2(0) = SYSDATETIME();
    DECLARE @KalemId INT, @Orijinal DATETIME2(0), @Planlanan DATETIME2(0), @Durum VARCHAR(12),
            @IlacAd NVARCHAR(160), @SonrakiPlan DATETIME2(0), @OncekiErteleme INT, @Hata NVARCHAR(400), @Guncellenen INT;

    /* Açık transaction yok: kontroller okuma yapar, değişiklik tek UPDATE (trigger dahil atomik).
       Arada doz değiştiyse UPDATE'in WHERE koşulu tutmaz (iyimser eşzamanlılık) ve 50055 döner.
       Böylece yordam dış bir transaction içinde (ör. 12_dogrulama) çağrıldığında da onu kendi başına geri almaz. */
    SELECT @KalemId = d.ReceteKalemId, @Orijinal = d.OrijinalZaman, @Planlanan = d.PlanlananZaman,
           @Durum = d.Durum, @IlacAd = i.Ad
    FROM dbo.DozPlani d
    JOIN dbo.ReceteKalem k ON k.ReceteKalemId = d.ReceteKalemId
    JOIN dbo.Ilac i        ON i.IlacId = k.IlacId
    WHERE d.DozId = @DozId;

    IF @KalemId IS NULL THROW 50020, N'Doz bulunamadı.', 1;
    IF dbo.fn_OnayYetkisiVarMi(@DozId, @KullaniciId) = 0
        THROW 50021, N'Bu kullanıcının dozu erteleme yetkisi yok.', 1;
    IF @Durum <> 'BEKLIYOR' THROW 50022, N'Doz zaten işlenmiş.', 1;
    IF @Planlanan > DATEADD(MINUTE, 60, @Simdi)
        THROW 50052, N'Doz saatine 60 dakikadan fazla varken ertelenemez.', 1;

    SET @YeniZaman = DATEADD(MINUTE, @Dakika, CASE WHEN @Planlanan > @Simdi THEN @Planlanan ELSE @Simdi END);

    SELECT @OncekiErteleme = ISNULL(SUM(DATEDIFF(MINUTE, l.EskiZaman, l.YeniZaman)), 0)
    FROM dbo.DozKaydirmaLog l
    WHERE l.DozId = @DozId AND l.Neden = 'MANUEL';

    IF @OncekiErteleme + DATEDIFF(MINUTE, @Planlanan, @YeniZaman) > @MaxErtelemeDakika
    BEGIN
        SET @Hata = CONCAT(N'Bu doz toplamda en fazla ', @MaxErtelemeDakika, N' dakika ertelenebilir.');
        THROW 50053, @Hata, 1;
    END;

    SELECT TOP (1) @SonrakiPlan = PlanlananZaman
    FROM dbo.DozPlani
    WHERE ReceteKalemId = @KalemId AND Durum = 'BEKLIYOR' AND OrijinalZaman > @Orijinal
    ORDER BY OrijinalZaman;

    IF @SonrakiPlan IS NOT NULL AND @YeniZaman >= @SonrakiPlan
        THROW 50054, N'Doz bir sonraki dozun saatine kadar ertelenemez; dozu şimdi alın veya hekiminize danışın.', 1;

    BEGIN TRY
        EXEC sys.sp_set_session_context @key = N'kaydirma_nedeni', @value = 'MANUEL';
        UPDATE dbo.DozPlani
        SET PlanlananZaman   = @YeniZaman,
            KaydirmaDakika   = KaydirmaDakika + DATEDIFF(MINUTE, @Planlanan, @YeniZaman),
            GuncellemeZamani = @Simdi
        WHERE DozId = @DozId AND Durum = 'BEKLIYOR' AND PlanlananZaman = @Planlanan;
        SET @Guncellenen = @@ROWCOUNT;
        EXEC sys.sp_set_session_context @key = N'kaydirma_nedeni', @value = NULL;
    END TRY
    BEGIN CATCH
        EXEC sys.sp_set_session_context @key = N'kaydirma_nedeni', @value = NULL;
        THROW;
    END CATCH;

    IF @Guncellenen = 0
        THROW 50055, N'Doz bu sırada değişti; lütfen tekrar deneyin.', 1;

    SET @Mesaj = CONCAT(@IlacAd, N' dozu ', CONVERT(CHAR(5), @YeniZaman, 108), N' saatine ertelendi.');
END;
GO

/* =====================================================================
   RAPORLU İLAÇ VE DOKTOR TAKİBİ
   ===================================================================== */

/* Raporlu reçetelerin ilaç satırları. @HastaId NULL ise tüm hastalar (bildirim üretimi için).
   @Bugun NULL ise bugünün tarihi (doğrulama scriptinde belirli bir gün denenebilsin diye parametre).
   StokDurumu:
     PASIF                  -> ilaç kalemi pasif
     BITTI                  -> elde ilaç kalmadı
     KRITIK                 -> kritik stok eşiğinde veya altında
     RAPOR_BITMEDEN_BITECEK -> eldeki ilaç, rapor (veya tedavi) bitişinden önce tükenecek
     YETERLI */
CREATE OR ALTER FUNCTION dbo.fn_RaporluIlacTakip (@HastaId INT, @Bugun DATE)
RETURNS TABLE
AS
RETURN
    SELECT r.ReceteId, r.ReceteNo, r.HastaId, h.Ad + N' ' + h.Soyad AS HastaAdSoyad,
           r.DoktorId, dr.KullaniciId AS DoktorKullaniciId,
           dr.Ad + N' ' + dr.Soyad AS DoktorAdSoyad, dr.Brans, dr.Kurum,
           r.RaporBaslangic, r.RaporBitis, r.KontrolTarihi,
           DATEDIFF(DAY, b.Bugun, r.RaporBitis) AS RaporKalanGun,
           CASE WHEN r.KontrolTarihi IS NULL THEN NULL ELSE DATEDIFF(DAY, b.Bugun, r.KontrolTarihi) END AS KontrolKalanGun,
           CASE WHEN r.RaporBitis < b.Bugun THEN 'RAPOR_BITTI'
                WHEN DATEDIFF(DAY, b.Bugun, r.RaporBitis) <= 15 THEN 'YENILEME_YAKLASIYOR'
                ELSE 'GECERLI' END AS RaporDurumu,
           CASE WHEN r.KontrolTarihi IS NULL THEN 'PLANLANMADI'
                WHEN r.KontrolTarihi < b.Bugun THEN 'GECTI'
                WHEN DATEDIFF(DAY, b.Bugun, r.KontrolTarihi) <= 7 THEN 'YAKLASIYOR'
                ELSE 'PLANLANDI' END AS KontrolDurumu,
           k.ReceteKalemId, i.IlacId, i.Barkod, i.Ad AS IlacAd, i.Form,
           k.DozMiktari, k.GunlukDozSayisi, k.ToplamAdet, k.KalanAdet, k.KritikStokAdet,
           k.BitisTarihi AS TedaviBitis, k.AktifMi AS KalemAktifMi,
           y.YeterlilikGun,
           CASE WHEN y.YeterlilikGun IS NULL THEN NULL ELSE DATEADD(DAY, y.YeterlilikGun, b.Bugun) END AS TahminiBitisTarihi,
           CASE WHEN k.AktifMi = 0 THEN 'PASIF'
                WHEN k.KalanAdet <= 0 THEN 'BITTI'
                WHEN k.KalanAdet <= k.KritikStokAdet THEN 'KRITIK'
                WHEN ib.IhtiyacBitis >= b.Bugun AND y.YeterlilikGun < DATEDIFF(DAY, b.Bugun, ib.IhtiyacBitis)
                     THEN 'RAPOR_BITMEDEN_BITECEK'
                ELSE 'YETERLI' END AS StokDurumu
    FROM dbo.Recete r
    CROSS APPLY (SELECT ISNULL(@Bugun, CAST(SYSDATETIME() AS DATE)) AS Bugun) b
    JOIN dbo.Hasta h        ON h.HastaId = r.HastaId
    JOIN dbo.ReceteKalem k  ON k.ReceteId = r.ReceteId
    JOIN dbo.Ilac i         ON i.IlacId = k.IlacId
    LEFT JOIN dbo.Doktor dr ON dr.DoktorId = r.DoktorId
    CROSS APPLY (SELECT CAST(FLOOR(k.KalanAdet / NULLIF(k.GunlukDozSayisi * k.DozMiktari, 0)) AS INT) AS YeterlilikGun) y
    CROSS APPLY (SELECT CASE WHEN k.BitisTarihi < r.RaporBitis THEN k.BitisTarihi ELSE r.RaporBitis END AS IhtiyacBitis) ib
    WHERE r.RaporluMu = 1
      AND (@HastaId IS NULL OR r.HastaId = @HastaId);
GO

/* Doktor paneli: bu kullanıcıya (Doktor.KullaniciId) ait raporlu reçeteler. */
CREATE OR ALTER FUNCTION dbo.fn_DoktorRaporluHastalar (@KullaniciId INT, @Bugun DATE)
RETURNS TABLE
AS
RETURN
    SELECT r.ReceteId, r.ReceteNo, h.HastaId, h.Ad + N' ' + h.Soyad AS HastaAdSoyad,
           dbo.fn_YasHesapla(h.DogumTarihi, b.Bugun) AS Yas,
           r.RaporBaslangic, r.RaporBitis, r.KontrolTarihi,
           DATEDIFF(DAY, b.Bugun, r.RaporBitis) AS RaporKalanGun,
           CASE WHEN r.KontrolTarihi IS NULL THEN NULL ELSE DATEDIFF(DAY, b.Bugun, r.KontrolTarihi) END AS KontrolKalanGun,
           (SELECT COUNT(*) FROM dbo.ReceteKalem k
            WHERE k.ReceteId = r.ReceteId AND k.AktifMi = 1 AND k.KalanAdet <= k.KritikStokAdet) AS KritikStokIlacSayisi,
           dbo.fn_TedaviUyumOrani(h.HastaId, DATEADD(DAY, -30, b.Bugun), b.Bugun) AS UyumYuzdesi30Gun
    FROM dbo.Doktor d
    CROSS APPLY (SELECT ISNULL(@Bugun, CAST(SYSDATETIME() AS DATE)) AS Bugun) b
    JOIN dbo.Recete r ON r.DoktorId = d.DoktorId AND r.RaporluMu = 1
    JOIN dbo.Hasta h  ON h.HastaId = r.HastaId
    WHERE d.KullaniciId = @KullaniciId;
GO

/* Kontrol tarihini planlar. Doktor/ADMIN veya hasta/onay yetkili yakın yapabilir (randevuyu hasta da alabilir).
   Hasta tarafına ve (işlemi doktor yapmadıysa) doktora bildirim gider; işlemi yapan kendine bildirim almaz. */
CREATE OR ALTER PROCEDURE dbo.sp_ReceteKontrolGuncelle
    @ReceteId      INT,
    @KullaniciId   INT,
    @KontrolTarihi DATE
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @Bugun DATE = CAST(SYSDATETIME() AS DATE);
    DECLARE @HastaId INT, @HastaAdSoyad NVARCHAR(130), @DoktorKullaniciId INT, @DoktorAdSoyad NVARCHAR(130), @Mesaj NVARCHAR(400);

    SELECT @HastaId = r.HastaId, @HastaAdSoyad = h.Ad + N' ' + h.Soyad,
           @DoktorKullaniciId = d.KullaniciId, @DoktorAdSoyad = d.Ad + N' ' + d.Soyad
    FROM dbo.Recete r
    JOIN dbo.Hasta h       ON h.HastaId = r.HastaId
    LEFT JOIN dbo.Doktor d ON d.DoktorId = r.DoktorId
    WHERE r.ReceteId = @ReceteId;

    IF @HastaId IS NULL THROW 50060, N'Reçete bulunamadı.', 1;
    IF dbo.fn_ReceteYetkiSeviyesi(@ReceteId, @KullaniciId) = 0
        THROW 50062, N'Bu reçetenin kontrol tarihini değiştirme yetkiniz yok.', 1;
    IF @KontrolTarihi IS NULL OR @KontrolTarihi < @Bugun OR @KontrolTarihi > DATEADD(YEAR, 1, @Bugun)
        THROW 50064, N'Kontrol tarihi bugün ile 1 yıl sonrası arasında olmalıdır.', 1;

    SET @Mesaj = CONCAT(N'Kontrol tarihi ', CONVERT(VARCHAR(10), @KontrolTarihi, 104), N' olarak planlandı',
                        CASE WHEN @DoktorAdSoyad IS NULL THEN N'' ELSE CONCAT(N' (Dr. ', @DoktorAdSoyad, N')') END, N'.');

    BEGIN TRANSACTION;

    UPDATE dbo.Recete SET KontrolTarihi = @KontrolTarihi WHERE ReceteId = @ReceteId;

    INSERT INTO dbo.Bildirim (KullaniciId, Tur, Mesaj)
    SELECT a.KullaniciId, 'RAPOR', CASE WHEN a.KendisiMi = 1 THEN @Mesaj ELSE CONCAT(@HastaAdSoyad, N' - ', @Mesaj) END
    FROM dbo.fn_HastaBildirimAlicilari(@HastaId) a
    WHERE a.KullaniciId <> @KullaniciId
    UNION ALL
    SELECT @DoktorKullaniciId, 'RAPOR', CONCAT(@HastaAdSoyad, N' - ', @Mesaj)
    WHERE @DoktorKullaniciId IS NOT NULL AND @DoktorKullaniciId <> @KullaniciId;

    COMMIT TRANSACTION;
END;
GO

/* Raporu uzatır (yalnız reçeteyi yazan doktor veya ADMIN). Bitişi eski rapor bitişine bağlı aktif ilaç
   kalemleri de uzatılır ve sp_DozPlaniOlustur ile eksik doz planı üretilir; hatırlatıcı kesintisiz devam eder. */
CREATE OR ALTER PROCEDURE dbo.sp_RaporUzat
    @ReceteId         INT,
    @KullaniciId      INT,
    @YeniBitis        DATE,
    @KontrolTarihi    DATE = NULL,
    @EklenenDozSayisi INT = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    SET @EklenenDozSayisi = 0;

    DECLARE @Bugun DATE = CAST(SYSDATETIME() AS DATE);
    DECLARE @HastaId INT, @HastaAdSoyad NVARCHAR(130), @RaporluMu BIT, @EskiBitis DATE, @Mesaj NVARCHAR(400),
            @KalemId INT = 0, @n INT;

    SELECT @HastaId = r.HastaId, @HastaAdSoyad = h.Ad + N' ' + h.Soyad, @RaporluMu = r.RaporluMu, @EskiBitis = r.RaporBitis
    FROM dbo.Recete r
    JOIN dbo.Hasta h ON h.HastaId = r.HastaId
    WHERE r.ReceteId = @ReceteId;

    IF @HastaId IS NULL THROW 50060, N'Reçete bulunamadı.', 1;
    IF @RaporluMu = 0 THROW 50061, N'Reçete raporlu değil.', 1;
    IF dbo.fn_ReceteYetkiSeviyesi(@ReceteId, @KullaniciId) < 2
        THROW 50062, N'Raporu yalnız reçeteyi yazan doktor uzatabilir.', 1;
    IF @YeniBitis IS NULL OR @YeniBitis <= @EskiBitis OR @YeniBitis < @Bugun
        THROW 50063, N'Yeni rapor bitişi mevcut bitişten ve bugünden sonra olmalıdır.', 1;
    IF @YeniBitis > DATEADD(YEAR, 2, @Bugun)
        THROW 50063, N'Rapor en fazla 2 yıl sonrasına uzatılabilir.', 1;
    IF @KontrolTarihi IS NOT NULL AND (@KontrolTarihi < @Bugun OR @KontrolTarihi > @YeniBitis)
        THROW 50064, N'Kontrol tarihi bugün ile yeni rapor bitişi arasında olmalıdır.', 1;

    BEGIN TRY
        BEGIN TRANSACTION;

        UPDATE dbo.Recete
        SET RaporBitis = @YeniBitis, KontrolTarihi = ISNULL(@KontrolTarihi, KontrolTarihi)
        WHERE ReceteId = @ReceteId;

        UPDATE dbo.ReceteKalem
        SET BitisTarihi = @YeniBitis
        WHERE ReceteId = @ReceteId AND AktifMi = 1 AND BitisTarihi = @EskiBitis;

        WHILE 1 = 1
        BEGIN
            SELECT TOP (1) @KalemId = k.ReceteKalemId
            FROM dbo.ReceteKalem k
            WHERE k.ReceteId = @ReceteId AND k.AktifMi = 1 AND k.BitisTarihi = @YeniBitis
              AND k.ReceteKalemId > @KalemId
              AND EXISTS (SELECT 1 FROM dbo.ReceteKalemSaat s WHERE s.ReceteKalemId = k.ReceteKalemId)
            ORDER BY k.ReceteKalemId;
            IF @@ROWCOUNT = 0 BREAK;

            SET @n = 0;
            EXEC dbo.sp_DozPlaniOlustur @ReceteKalemId = @KalemId, @EklenenSayisi = @n OUTPUT;
            SET @EklenenDozSayisi += ISNULL(@n, 0);
        END;

        SET @Mesaj = CONCAT(N'Rapor ', CONVERT(VARCHAR(10), @YeniBitis, 104), N' tarihine kadar uzatıldı',
                            CASE WHEN @KontrolTarihi IS NULL THEN N''
                                 ELSE CONCAT(N'; kontrol tarihi ', CONVERT(VARCHAR(10), @KontrolTarihi, 104)) END, N'.');

        INSERT INTO dbo.Bildirim (KullaniciId, Tur, Mesaj)
        SELECT a.KullaniciId, 'RAPOR', CASE WHEN a.KendisiMi = 1 THEN @Mesaj ELSE CONCAT(@HastaAdSoyad, N' - ', @Mesaj) END
        FROM dbo.fn_HastaBildirimAlicilari(@HastaId) a
        WHERE a.KullaniciId <> @KullaniciId;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

/* Zamanlayıcı (services/takip) saatte bir çağırır; aynı gün aynı mesajı aynı kişiye ikinci kez yazmaz.
   Eşik günlerinde bildirim üretir (her gün değil):
     Rapor bitişine 15, 7, 3, 1, 0 gün   -> hasta + yakınlar;  7 ve 0 gün -> reçeteyi yazan doktor
     Kontrol tarihine 7, 1, 0 gün        -> hasta + yakınlar;  kontrol 1 gün geçtiyse "yeni tarih planlayın"
     İlaç rapordan önce bitecekse 7, 3, 1 gün kala -> hasta + yakınlar */
CREATE OR ALTER PROCEDURE dbo.sp_RaporKontrolBildirimleriUret
    @Bugun          DATE = NULL,
    @BildirimSayisi INT = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    SET @Bugun = ISNULL(@Bugun, CAST(SYSDATETIME() AS DATE));
    SET @BildirimSayisi = 0;

    DECLARE @Rec TABLE (
        ReceteId INT PRIMARY KEY, HastaId INT, HastaAdSoyad NVARCHAR(130), DoktorKullaniciId INT,
        DoktorMetni NVARCHAR(140), RaporBitis DATE, KontrolTarihi DATE,
        RaporKalanGun INT, KontrolKalanGun INT, Ilaclar NVARCHAR(200));
    DECLARE @Aday TABLE (KullaniciId INT NOT NULL, Mesaj NVARCHAR(400) NOT NULL);
    DECLARE @Kilit INT;

    INSERT INTO @Rec
    SELECT ReceteId, HastaId, HastaAdSoyad, DoktorKullaniciId,
           CASE WHEN DoktorAdSoyad IS NULL THEN N'doktorunuz' ELSE N'Dr. ' + DoktorAdSoyad END,
           RaporBitis, KontrolTarihi, RaporKalanGun, KontrolKalanGun,
           LEFT(STRING_AGG(CAST(IlacAd AS NVARCHAR(MAX)), N', ') WITHIN GROUP (ORDER BY IlacAd), 200)
    FROM dbo.fn_RaporluIlacTakip(NULL, @Bugun)
    WHERE KalemAktifMi = 1
    GROUP BY ReceteId, HastaId, HastaAdSoyad, DoktorKullaniciId, DoktorAdSoyad,
             RaporBitis, KontrolTarihi, RaporKalanGun, KontrolKalanGun;

    /* 1) Rapor bitişi: hasta tarafı */
    INSERT INTO @Aday (KullaniciId, Mesaj)
    SELECT a.KullaniciId,
           CONCAT(CASE WHEN a.KendisiMi = 1 THEN N'' ELSE x.HastaAdSoyad + N' - ' END,
                  CASE WHEN x.RaporKalanGun = 0
                       THEN CONCAT(N'Raporlu ilaç raporu bugün bitiyor (', x.Ilaclar, N').')
                       ELSE CONCAT(N'Raporlu ilaç raporunun bitmesine ', x.RaporKalanGun, N' gün kaldı (',
                                   x.Ilaclar, N'; bitiş ', CONVERT(VARCHAR(10), x.RaporBitis, 104), N').') END,
                  N' Yenileme için ', x.DoktorMetni, N' ile görüşün.')
    FROM @Rec x
    CROSS APPLY dbo.fn_HastaBildirimAlicilari(x.HastaId) a
    WHERE x.RaporKalanGun IN (15, 7, 3, 1, 0);

    /* 1b) Rapor bitişi: doktor */
    INSERT INTO @Aday (KullaniciId, Mesaj)
    SELECT x.DoktorKullaniciId,
           CONCAT(x.HastaAdSoyad, N' - rapor ',
                  CASE WHEN x.RaporKalanGun = 0 THEN N'bugün bitiyor' ELSE CONCAT(x.RaporKalanGun, N' gün sonra bitiyor') END,
                  N' (', x.Ilaclar, N').')
    FROM @Rec x
    WHERE x.DoktorKullaniciId IS NOT NULL AND x.RaporKalanGun IN (7, 0);

    /* 2) Kontrol tarihi: hasta tarafı */
    INSERT INTO @Aday (KullaniciId, Mesaj)
    SELECT a.KullaniciId,
           CONCAT(CASE WHEN a.KendisiMi = 1 THEN N'' ELSE x.HastaAdSoyad + N' - ' END,
                  CASE WHEN x.KontrolKalanGun = 0  THEN CONCAT(N'Bugün kontrol günü (', x.DoktorMetni, N').')
                       WHEN x.KontrolKalanGun = -1 THEN CONCAT(N'Dünkü kontrol tarihi (', CONVERT(VARCHAR(10), x.KontrolTarihi, 104),
                                                              N') geçti. Kontrole gittiyseniz yeni kontrol tarihini girin.')
                       ELSE CONCAT(N'Kontrol randevusu ', CONVERT(VARCHAR(10), x.KontrolTarihi, 104), N' (',
                                   x.KontrolKalanGun, N' gün kaldı, ', x.DoktorMetni, N').') END)
    FROM @Rec x
    CROSS APPLY dbo.fn_HastaBildirimAlicilari(x.HastaId) a
    WHERE x.KontrolKalanGun IN (7, 1, 0, -1);

    /* 3) Eldeki ilaç rapor (veya tedavi) bitmeden tükenecek */
    INSERT INTO @Aday (KullaniciId, Mesaj)
    SELECT a.KullaniciId,
           CONCAT(CASE WHEN a.KendisiMi = 1 THEN N'' ELSE t.HastaAdSoyad + N' - ' END,
                  t.IlacAd, N' yaklaşık ', t.YeterlilikGun, N' gün yetecek; rapor ',
                  CONVERT(VARCHAR(10), t.RaporBitis, 104), N' tarihine kadar geçerli. İlacı eczaneden temin edin.')
    FROM dbo.fn_RaporluIlacTakip(NULL, @Bugun) t
    CROSS APPLY dbo.fn_HastaBildirimAlicilari(t.HastaId) a
    WHERE t.StokDurumu = 'RAPOR_BITMEDEN_BITECEK' AND t.YeterlilikGun IN (7, 3, 1);

    BEGIN TRANSACTION;

    EXEC @Kilit = sys.sp_getapplock @Resource = N'eilac.rapor_bildirim', @LockMode = 'Exclusive',
                                    @LockOwner = 'Transaction', @LockTimeout = 10000;
    IF @Kilit < 0
    BEGIN
        -- Kilit alınamadı: hiçbir şey değişmedi. ROLLBACK yerine COMMIT, çünkü yordam dış bir
        -- transaction içinde çağrıldıysa (ör. 12_dogrulama) ROLLBACK onu da geri alırdı.
        COMMIT TRANSACTION;
        RETURN;
    END;

    /* Tekrar kontrolü gerçek takvim gününe göredir (@Bugun doğrulama için ileri tarih olabilir). */
    INSERT INTO dbo.Bildirim (KullaniciId, Tur, Mesaj)
    SELECT DISTINCT x.KullaniciId, 'RAPOR', LEFT(x.Mesaj, 400)
    FROM @Aday x
    WHERE NOT EXISTS (SELECT 1 FROM dbo.Bildirim b
                      WHERE b.KullaniciId = x.KullaniciId AND b.Tur = 'RAPOR' AND b.Mesaj = LEFT(x.Mesaj, 400)
                        AND b.OlusturmaZamani >= CAST(CAST(SYSDATETIME() AS DATE) AS DATETIME2(0)));
    SET @BildirimSayisi = @@ROWCOUNT;

    COMMIT TRANSACTION;
END;
GO

/* Doktor rolü takip ekranlarını doğrudan da sorgulayabilsin (07_guvenlik.sql ile aynı yaklaşım). */
GRANT SELECT ON dbo.fn_RaporluIlacTakip      TO rol_doktor;
GRANT SELECT ON dbo.fn_DoktorRaporluHastalar TO rol_doktor;
GO

PRINT N'11_doz_rapor_takip.sql: doz hatırlatıcı ve raporlu takip nesneleri hazır.';
GO
