/* =====================================================================
   e-İlaç | 12 - Doz hatırlatıcı ve raporlu takip doğrulaması (11_doz_rapor_takip.sql)
   08_ornek_veri.sql verisine göre yazılmıştır. Veriyi kalıcı değiştirmez: değişiklik yapan senaryolar
   transaction içinde çalışıp geri alınır. Beklenen sonuç tutmazsa 50099 hatası verir (sqlcmd -b -> db:kur durur).

   Örnek veri: Ayşe (HastaId 1, KullaniciId 2, ORTAK), Mehmet (3, Ayşe'nin onay yetkili yakını),
   Dr. Can (KullaniciId 4, DoktorId 1), Elif (5, HastaId 2, Deniz'in velisi), Admin (1).
   Ayşe'nin raporlu reçetesi: ReceteId 1, rapor bitişi bugün+10, kontrol bugün+7.
   ===================================================================== */
USE EIlacDB;
GO
SET NOCOUNT ON;

PRINT N'--- 1) Erişim fonksiyonları ---';
IF dbo.fn_HastaErisimVarMi(1, 2) <> 1 THROW 50099, N'DOĞRULAMA: hasta kendi verisini görmeli.', 1;
IF dbo.fn_HastaErisimVarMi(1, 3) <> 1 THROW 50099, N'DOĞRULAMA: yakın hastanın verisini görmeli.', 1;
IF dbo.fn_HastaErisimVarMi(1, 4) <> 1 THROW 50099, N'DOĞRULAMA: reçeteyi yazan doktor görmeli.', 1;
IF dbo.fn_HastaErisimVarMi(1, 1) <> 1 THROW 50099, N'DOĞRULAMA: ADMIN görmeli.', 1;
IF dbo.fn_HastaErisimVarMi(1, 5) <> 0 THROW 50099, N'DOĞRULAMA: ilgisiz kullanıcı görmemeli.', 1;
IF dbo.fn_HastaErisimVarMi(2, 3) <> 0 THROW 50099, N'DOĞRULAMA: başka hastanın yakını görmemeli.', 1;
IF dbo.fn_ReceteYetkiSeviyesi(1, 4) <> 2 THROW 50099, N'DOĞRULAMA: reçete doktoru seviye 2 olmalı.', 1;
IF dbo.fn_ReceteYetkiSeviyesi(1, 2) <> 1 THROW 50099, N'DOĞRULAMA: hasta seviye 1 olmalı.', 1;
IF dbo.fn_ReceteYetkiSeviyesi(1, 3) <> 1 THROW 50099, N'DOĞRULAMA: onay yetkili yakın seviye 1 olmalı.', 1;
IF dbo.fn_ReceteYetkiSeviyesi(1, 5) <> 0 THROW 50099, N'DOĞRULAMA: ilgisiz kullanıcı seviye 0 olmalı.', 1;
IF dbo.fn_DozMetni(2.50, 'SURUP') <> N'2,5 ml' THROW 50099, N'DOĞRULAMA: fn_DozMetni biçimi.', 1;
PRINT N'  tamam';
GO

PRINT N'--- 2) Zamanı gelen doz hatırlatması (geri alınır) ---';
BEGIN TRANSACTION;
    DECLARE @DozId BIGINT, @n1 INT, @n2 INT, @Adet1 INT, @Adet2 INT;
    SELECT TOP (1) @DozId = DozId FROM dbo.DozPlani
    WHERE ReceteKalemId = 1 AND Durum = 'BEKLIYOR' AND PlanlananZaman > SYSDATETIME()
    ORDER BY OrijinalZaman;
    IF @DozId IS NULL THROW 50099, N'DOĞRULAMA: test için bekleyen doz bulunamadı.', 1;

    -- Dozu 2 dk sonraya al (SISTEM nedeniyle; erteleme toplamına sayılmaz)
    EXEC sys.sp_set_session_context @key = N'kaydirma_nedeni', @value = 'SISTEM';
    UPDATE dbo.DozPlani SET PlanlananZaman = DATEADD(MINUTE, 2, CAST(SYSDATETIME() AS DATETIME2(0))) WHERE DozId = @DozId;
    EXEC sys.sp_set_session_context @key = N'kaydirma_nedeni', @value = NULL;

    EXEC dbo.sp_DozHatirlatmalariUret @HatirlatmaSayisi = @n1 OUTPUT;
    SELECT @Adet1 = COUNT(*) FROM dbo.Bildirim WHERE DozId = @DozId AND Tur = 'DOZ';
    SELECT N'Hatırlatma' AS Asama, @n1 AS HatirlatilanDoz, KullaniciId, Mesaj FROM dbo.Bildirim WHERE DozId = @DozId;

    IF @n1 < 1 OR @Adet1 < 1 THROW 50099, N'DOĞRULAMA: zamanı gelen doz için hatırlatma üretilmedi.', 1;
    IF NOT EXISTS (SELECT 1 FROM dbo.Bildirim WHERE DozId = @DozId AND KullaniciId = 2)
        THROW 50099, N'DOĞRULAMA: hatırlatma hastaya gitmeli.', 1;
    IF EXISTS (SELECT 1 FROM dbo.Bildirim WHERE DozId = @DozId AND KullaniciId = 3 AND Tur = 'DOZ')
        THROW 50099, N'DOĞRULAMA: ORTAK modda ilk hatırlatma yakına gitmemeli.', 1;

    EXEC dbo.sp_DozHatirlatmalariUret @HatirlatmaSayisi = @n2 OUTPUT;
    SELECT @Adet2 = COUNT(*) FROM dbo.Bildirim WHERE DozId = @DozId AND Tur = 'DOZ';
    IF @Adet2 <> @Adet1 THROW 50099, N'DOĞRULAMA: aynı doz için ikinci hatırlatma üretilmemeli.', 1;
IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
PRINT N'  tamam';
GO

PRINT N'--- 3) Doz erteleme (geri alınır) ---';
BEGIN TRANSACTION;
    DECLARE @DozId BIGINT, @Yeni DATETIME2(0), @Mesaj NVARCHAR(400), @Plan DATETIME2(0);
    SELECT TOP (1) @DozId = DozId FROM dbo.DozPlani
    WHERE ReceteKalemId = 1 AND Durum = 'BEKLIYOR' AND PlanlananZaman > SYSDATETIME()
    ORDER BY OrijinalZaman;

    -- Doz 10 dk gecikmiş olsun
    EXEC sys.sp_set_session_context @key = N'kaydirma_nedeni', @value = 'SISTEM';
    UPDATE dbo.DozPlani SET PlanlananZaman = DATEADD(MINUTE, -10, CAST(SYSDATETIME() AS DATETIME2(0))) WHERE DozId = @DozId;
    EXEC sys.sp_set_session_context @key = N'kaydirma_nedeni', @value = NULL;

    EXEC dbo.sp_DozErtele @DozId = @DozId, @KullaniciId = 2, @Dakika = 15, @YeniZaman = @Yeni OUTPUT, @Mesaj = @Mesaj OUTPUT;
    SELECT @Plan = PlanlananZaman FROM dbo.DozPlani WHERE DozId = @DozId;
    SELECT N'Erteleme 1 (hasta)' AS Asama, @Yeni AS YeniZaman, @Mesaj AS Mesaj;
    IF @Plan <> @Yeni OR @Yeni <= SYSDATETIME() THROW 50099, N'DOĞRULAMA: erteleme planlanan zamanı ileri almalı.', 1;
    IF NOT EXISTS (SELECT 1 FROM dbo.DozKaydirmaLog WHERE DozId = @DozId AND Neden = 'MANUEL')
        THROW 50099, N'DOĞRULAMA: erteleme kaydırma geçmişine MANUEL yazılmalı.', 1;

    -- ORTAK modda onay yetkili yakın da erteleyebilir (toplam 25 + 30 = 55 dk)
    EXEC dbo.sp_DozErtele @DozId = @DozId, @KullaniciId = 3, @Dakika = 30, @YeniZaman = @Yeni OUTPUT, @Mesaj = @Mesaj OUTPUT;
    SELECT N'Erteleme 2 (yakın)' AS Asama, @Yeni AS YeniZaman, @Mesaj AS Mesaj;

    -- Üst sınır: 55 + 90 > 120 -> 50053 (XACT_ABORT nedeniyle transaction commit edilemez olur; senaryonun son adımıdır)
    BEGIN TRY
        EXEC dbo.sp_DozErtele @DozId = @DozId, @KullaniciId = 2, @Dakika = 90, @YeniZaman = @Yeni OUTPUT, @Mesaj = @Mesaj OUTPUT;
        THROW 50099, N'DOĞRULAMA: toplam erteleme üst sınırı aşılabildi.', 1;
    END TRY
    BEGIN CATCH
        IF ERROR_NUMBER() <> 50053 THROW;
        PRINT N'  Beklenen ret (üst sınır): ' + ERROR_MESSAGE();
    END CATCH
IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
GO

-- Kayıt değiştirmeyen ret senaryoları (transaction dışında)
DECLARE @Uzak BIGINT = (SELECT TOP (1) DozId FROM dbo.DozPlani
                        WHERE ReceteKalemId = 1 AND Durum = 'BEKLIYOR' AND PlanlananZaman > DATEADD(HOUR, 3, SYSDATETIME())
                        ORDER BY OrijinalZaman);
BEGIN TRY
    EXEC dbo.sp_DozErtele @DozId = @Uzak, @KullaniciId = 4, @Dakika = 15;
    THROW 50099, N'DOĞRULAMA: doktor hastanın dozunu erteleyememeli.', 1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() <> 50021 THROW;
    PRINT N'  Beklenen ret (yetki): ' + ERROR_MESSAGE();
END CATCH
BEGIN TRY
    EXEC dbo.sp_DozErtele @DozId = @Uzak, @KullaniciId = 2, @Dakika = 15;
    THROW 50099, N'DOĞRULAMA: saatine çok varken doz ertelenememeli.', 1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() <> 50052 THROW;
    PRINT N'  Beklenen ret (erken): ' + ERROR_MESSAGE();
END CATCH
BEGIN TRY
    EXEC dbo.sp_DozErtele @DozId = @Uzak, @KullaniciId = 2, @Dakika = 3;
    THROW 50099, N'DOĞRULAMA: 5 dk altı erteleme reddedilmeli.', 1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() <> 50051 THROW;
    PRINT N'  Beklenen ret (süre): ' + ERROR_MESSAGE();
END CATCH
PRINT N'  tamam';
GO

PRINT N'--- 4) Raporlu ilaç takibi ---';
SELECT ReceteId, IlacAd, RaporBitis, RaporKalanGun, RaporDurumu, KontrolTarihi, KontrolDurumu,
       KalanAdet, YeterlilikGun, TahminiBitisTarihi, StokDurumu
FROM dbo.fn_RaporluIlacTakip(1, NULL);
IF (SELECT COUNT(*) FROM dbo.fn_RaporluIlacTakip(1, NULL)) <> 2
    THROW 50099, N'DOĞRULAMA: Ayşe için 2 raporlu ilaç satırı beklenir.', 1;
IF EXISTS (SELECT 1 FROM dbo.fn_RaporluIlacTakip(1, NULL) WHERE RaporDurumu <> 'YENILEME_YAKLASIYOR' OR KontrolDurumu <> 'YAKLASIYOR')
    THROW 50099, N'DOĞRULAMA: rapor (10 gün) YENILEME_YAKLASIYOR, kontrol (7 gün) YAKLASIYOR olmalı.', 1;
IF EXISTS (SELECT 1 FROM dbo.fn_RaporluIlacTakip(3, NULL))
    THROW 50099, N'DOĞRULAMA: raporsuz reçete listelenmemeli.', 1;

SELECT * FROM dbo.fn_DoktorRaporluHastalar(4, NULL);
IF NOT EXISTS (SELECT 1 FROM dbo.fn_DoktorRaporluHastalar(4, NULL) WHERE HastaId = 1)
    THROW 50099, N'DOĞRULAMA: doktor panelinde Ayşe görünmeli.', 1;
IF EXISTS (SELECT 1 FROM dbo.fn_DoktorRaporluHastalar(2, NULL))
    THROW 50099, N'DOĞRULAMA: doktor olmayan kullanıcı için panel boş olmalı.', 1;
PRINT N'  tamam';
GO

PRINT N'--- 5) Rapor / kontrol bildirimleri (geri alınır) ---';
BEGIN TRANSACTION;
    DECLARE @Gun DATE = (SELECT DATEADD(DAY, -7, RaporBitis) FROM dbo.Recete WHERE ReceteId = 1);
    DECLARE @n1 INT, @n2 INT;
    EXEC dbo.sp_RaporKontrolBildirimleriUret @Bugun = @Gun, @BildirimSayisi = @n1 OUTPUT;
    SELECT N'Rapor bildirimi' AS Asama, KullaniciId, Mesaj FROM dbo.Bildirim
    WHERE Tur = 'RAPOR' AND OlusturmaZamani >= DATEADD(MINUTE, -1, SYSDATETIME());
    -- Rapor bitişine 7 gün: Ayşe (2), Mehmet (3) ve Dr. Can (4)
    IF @n1 < 3 THROW 50099, N'DOĞRULAMA: rapor bitişine 7 gün kala hasta, yakın ve doktora bildirim gitmeli.', 1;
    IF NOT EXISTS (SELECT 1 FROM dbo.Bildirim WHERE Tur = 'RAPOR' AND KullaniciId = 4 AND OlusturmaZamani >= DATEADD(MINUTE, -1, SYSDATETIME()))
        THROW 50099, N'DOĞRULAMA: doktora rapor bildirimi gitmeli.', 1;
    EXEC dbo.sp_RaporKontrolBildirimleriUret @Bugun = @Gun, @BildirimSayisi = @n2 OUTPUT;
    IF @n2 <> 0 THROW 50099, N'DOĞRULAMA: aynı gün ikinci çalıştırma bildirim üretmemeli.', 1;
IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
PRINT N'  tamam';
GO

PRINT N'--- 6) Kontrol tarihi ve rapor uzatma (geri alınır) ---';
BEGIN TRANSACTION;
    DECLARE @Kontrol DATE = DATEADD(DAY, 20, CAST(SYSDATETIME() AS DATE));
    DECLARE @EskiBitis DATE = (SELECT RaporBitis FROM dbo.Recete WHERE ReceteId = 1);
    DECLARE @YeniBitis DATE = DATEADD(DAY, 30, @EskiBitis);
    DECLARE @Eklenen INT, @Baslangic DATETIME2(0) = DATEADD(SECOND, -1, SYSDATETIME());

    EXEC dbo.sp_ReceteKontrolGuncelle @ReceteId = 1, @KullaniciId = 2, @KontrolTarihi = @Kontrol;
    IF (SELECT KontrolTarihi FROM dbo.Recete WHERE ReceteId = 1) <> @Kontrol
        THROW 50099, N'DOĞRULAMA: kontrol tarihi güncellenmeli.', 1;
    IF EXISTS (SELECT 1 FROM dbo.Bildirim WHERE Tur = 'RAPOR' AND KullaniciId = 2 AND OlusturmaZamani >= @Baslangic)
        THROW 50099, N'DOĞRULAMA: işlemi yapan kendine bildirim almamalı.', 1;
    IF NOT EXISTS (SELECT 1 FROM dbo.Bildirim WHERE Tur = 'RAPOR' AND KullaniciId = 4 AND OlusturmaZamani >= @Baslangic)
        THROW 50099, N'DOĞRULAMA: hasta kontrol girince doktora bildirim gitmeli.', 1;

    EXEC dbo.sp_RaporUzat @ReceteId = 1, @KullaniciId = 4, @YeniBitis = @YeniBitis, @EklenenDozSayisi = @Eklenen OUTPUT;
    SELECT N'Rapor uzatma' AS Asama, @YeniBitis AS YeniBitis, @Eklenen AS EklenenDoz;
    IF (SELECT RaporBitis FROM dbo.Recete WHERE ReceteId = 1) <> @YeniBitis
        THROW 50099, N'DOĞRULAMA: rapor bitişi uzamalı.', 1;
    IF EXISTS (SELECT 1 FROM dbo.ReceteKalem WHERE ReceteId = 1 AND AktifMi = 1 AND BitisTarihi <> @YeniBitis)
        THROW 50099, N'DOĞRULAMA: rapora bağlı ilaç kalemleri de uzamalı.', 1;
    -- Kalem 1 günde 2, kalem 2 günde 1 doz: 30 gün -> 90 yeni doz
    IF @Eklenen <> 90 THROW 50099, N'DOĞRULAMA: uzatılan 30 gün için 90 doz planlanmalı.', 1;
IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
GO

BEGIN TRY
    DECLARE @B DATE = DATEADD(DAY, 60, CAST(SYSDATETIME() AS DATE));
    EXEC dbo.sp_RaporUzat @ReceteId = 1, @KullaniciId = 2, @YeniBitis = @B;
    THROW 50099, N'DOĞRULAMA: hasta raporu uzatamamalı.', 1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() <> 50062 THROW;
    PRINT N'  Beklenen ret (rapor yetkisi): ' + ERROR_MESSAGE();
END CATCH
BEGIN TRY
    DECLARE @K DATE = DATEADD(DAY, 5, CAST(SYSDATETIME() AS DATE));
    EXEC dbo.sp_ReceteKontrolGuncelle @ReceteId = 1, @KullaniciId = 5, @KontrolTarihi = @K;
    THROW 50099, N'DOĞRULAMA: ilgisiz kullanıcı kontrol tarihini değiştirememeli.', 1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() <> 50062 THROW;
    PRINT N'  Beklenen ret (kontrol yetkisi): ' + ERROR_MESSAGE();
END CATCH
BEGIN TRY
    DECLARE @Gecmis DATE = DATEADD(DAY, -1, CAST(SYSDATETIME() AS DATE));
    EXEC dbo.sp_ReceteKontrolGuncelle @ReceteId = 1, @KullaniciId = 2, @KontrolTarihi = @Gecmis;
    THROW 50099, N'DOĞRULAMA: geçmiş kontrol tarihi reddedilmeli.', 1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() <> 50064 THROW;
    PRINT N'  Beklenen ret (geçmiş tarih): ' + ERROR_MESSAGE();
END CATCH
PRINT N'  tamam';
GO

PRINT N'12_dogrulama_doz_takip.sql: tüm senaryolar geçti.';
GO
