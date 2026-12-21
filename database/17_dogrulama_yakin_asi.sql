/* =====================================================================
   e-İlaç | 17 - Yakın matrisi, 2026 aşı takvimi ve ilaç tanıma doğrulaması (16_yakin_asi_ilac_tanima.sql)
   08_ornek_veri.sql verisine göre yazılmıştır. Değişiklik yapan senaryolar transaction içinde çalışıp geri alınır.
   Beklenen sonuç tutmazsa 50099 hatası verir (sqlcmd -b -> db:kur durur).

   Örnek veri: Ayşe (HastaId 1, KullaniciId 2, ORTAK), Mehmet (3, Ayşe'nin onay + ilaç ekleme yetkili yakını),
   Dr. Can (4), Elif (5, HastaId 2; hesabı olmayan Deniz'in (HastaId 3, YAKIN modu) yönetici velisi), Admin (1).
   ===================================================================== */
USE EIlacDB;
GO
SET NOCOUNT ON;

PRINT N'--- 1) Yetki fonksiyonları ---';
IF dbo.fn_YakinYonetimYetkisi(1, 2) <> 1 THROW 50099, N'DOĞRULAMA: hasta kendi yakınlarını yönetmeli.', 1;
IF dbo.fn_YakinYonetimYetkisi(1, 3) <> 0 THROW 50099, N'DOĞRULAMA: yönetim yetkisiz yakın yönetememeli.', 1;
IF dbo.fn_YakinYonetimYetkisi(3, 5) <> 1 THROW 50099, N'DOĞRULAMA: veli hesapsız çocuğun yakınlarını yönetmeli.', 1;
IF dbo.fn_YakinYonetimYetkisi(1, 1) <> 1 THROW 50099, N'DOĞRULAMA: ADMIN yönetmeli.', 1;
IF dbo.fn_IlacEklemeYetkisi(1, 3) <> 1 THROW 50099, N'DOĞRULAMA: ilaç ekleme yetkili yakın eklemeli.', 1;
IF dbo.fn_IlacEklemeYetkisi(1, 5) <> 0 THROW 50099, N'DOĞRULAMA: ilgisiz kullanıcı ilaç eklememeli.', 1;
IF dbo.fn_IlacEklemeYetkisi(1, 4) <> 0 THROW 50099, N'DOĞRULAMA: doktor bu yoldan ilaç eklememeli (reçete yazar).', 1;
IF (SELECT DozOnay FROM dbo.fn_YakinYetkiMatrisi(1) WHERE KullaniciId = 3) <> 'EVET'
    THROW 50099, N'DOĞRULAMA: ORTAK modda onay yetkili yakın dozu onaylamalı.', 1;
IF (SELECT COUNT(*) FROM dbo.fn_YakinYetkiMatrisi(3)) <> 1
    THROW 50099, N'DOĞRULAMA: hesapsız çocuğun matrisinde yalnız veli olmalı.', 1;
PRINT N'  tamam';
GO

PRINT N'--- 2) Yakın ekle / güncelle / çıkar ve onay modu (geri alınır) ---';
BEGIN TRANSACTION;
    DECLARE @Id INT;

    -- Ayşe, Elif'i bakıcı olarak ekler
    EXEC dbo.sp_HastaYakinEkle @HastaId = 1, @IslemYapanKullaniciId = 2, @YakinEposta = 'elif@eilac.local',
         @Iliski = 'BAKICI', @OnayYetkisi = 1, @HastaYakinId = @Id OUTPUT;
    IF @Id IS NULL OR dbo.fn_HastaErisimVarMi(1, 5) <> 1 THROW 50099, N'DOĞRULAMA: eklenen yakın hastayı görmeli.', 1;
    IF NOT EXISTS (SELECT 1 FROM dbo.Bildirim WHERE KullaniciId = 5 AND Tur = 'SISTEM' AND Mesaj LIKE N'%yakını olarak ekledi%')
        THROW 50099, N'DOĞRULAMA: eklenen yakına bilgi bildirimi gitmeli.', 1;

    EXEC dbo.sp_HastaYakinGuncelle @HastaId = 1, @IslemYapanKullaniciId = 2, @YakinKullaniciId = 5, @IlacEklemeYetkisi = 1;
    IF dbo.fn_IlacEklemeYetkisi(1, 5) <> 1 THROW 50099, N'DOĞRULAMA: güncellenen ilaç ekleme yetkisi geçerli olmalı.', 1;

    EXEC dbo.sp_HastaOnayModuGuncelle @HastaId = 1, @IslemYapanKullaniciId = 2, @OnayModu = 'KRITIKTE_YAKIN';
    IF (SELECT DozOnay FROM dbo.fn_YakinYetkiMatrisi(1) WHERE KullaniciId = 3) <> 'GECIKMEDE'
        THROW 50099, N'DOĞRULAMA: KRITIKTE_YAKIN modunda yakın yalnız gecikmede onaylamalı.', 1;

    -- Yakın kendini listeden çıkarabilir
    EXEC dbo.sp_HastaYakinKaldir @HastaId = 1, @IslemYapanKullaniciId = 5, @YakinKullaniciId = 5;
    IF dbo.fn_HastaErisimVarMi(1, 5) <> 0 THROW 50099, N'DOĞRULAMA: çıkarılan yakın hastayı görmemeli.', 1;
IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
GO

/* Ret senaryoları transaction dışında: XACT_ABORT nedeniyle hata dış transaction'ı commit edilemez yapar.
   Her yordam ret durumunda veri yazmadan (veya kendi transaction'ını geri alarak) hata verir. */
BEGIN TRY
    EXEC dbo.sp_HastaYakinEkle @HastaId = 1, @IslemYapanKullaniciId = 3, @YakinEposta = 'admin@eilac.local', @Iliski = 'DIGER';
    THROW 50099, N'DOĞRULAMA: yönetim yetkisi olmayan yakın, yakın ekleyememeli.', 1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() <> 50101 THROW;
    PRINT N'  Beklenen ret (yönetim yetkisi): ' + ERROR_MESSAGE();
END CATCH
BEGIN TRY
    EXEC dbo.sp_HastaYakinEkle @HastaId = 1, @IslemYapanKullaniciId = 2, @YakinEposta = 'mehmet@eilac.local', @Iliski = 'COCUK';
    THROW 50099, N'DOĞRULAMA: mükerrer yakın eklenmemeli.', 1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() <> 50104 THROW;
    PRINT N'  Beklenen ret (mükerrer): ' + ERROR_MESSAGE();
END CATCH
BEGIN TRY
    EXEC dbo.sp_HastaYakinEkle @HastaId = 1, @IslemYapanKullaniciId = 2, @YakinEposta = 'yok@eilac.local', @Iliski = 'DIGER';
    THROW 50099, N'DOĞRULAMA: kayıtsız e-posta eklenmemeli.', 1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() <> 50102 THROW;
    PRINT N'  Beklenen ret (kayıtsız e-posta): ' + ERROR_MESSAGE();
END CATCH
BEGIN TRY
    EXEC dbo.sp_HastaOnayModuGuncelle @HastaId = 3, @IslemYapanKullaniciId = 5, @OnayModu = 'ORTAK';
    THROW 50099, N'DOĞRULAMA: hesapsız hastada ORTAK mod reddedilmeli.', 1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() <> 50107 THROW;
    PRINT N'  Beklenen ret (hesapsız hasta onay modu): ' + ERROR_MESSAGE();
END CATCH
BEGIN TRY
    EXEC dbo.sp_HastaYakinKaldir @HastaId = 3, @IslemYapanKullaniciId = 5, @YakinKullaniciId = 5;
    THROW 50099, N'DOĞRULAMA: hesapsız çocuğun son velisi çıkarılamamalı.', 1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() <> 50107 THROW;
    PRINT N'  Beklenen ret (son veli): ' + ERROR_MESSAGE();
END CATCH
IF NOT EXISTS (SELECT 1 FROM dbo.HastaYakin WHERE HastaId = 3 AND YakinKullaniciId = 5)
    THROW 50099, N'DOĞRULAMA: reddedilen çıkarma geri alınmalıydı.', 1;
PRINT N'  tamam';
GO

PRINT N'--- 3) Yakının ilaç eklemesi ve doz planı (geri alınır) ---';
BEGIN TRANSACTION;
    DECLARE @ReceteId INT, @KalemId INT, @Doz INT, @Bugun DATE = CAST(SYSDATETIME() AS DATE);
    EXEC dbo.sp_KendiIlacimiEkle @HastaId = 1, @IslemYapanKullaniciId = 3, @IlacId = 4, @DozMiktari = 1,
         @GunlukDozSayisi = 2, @Saatler = '21:00, 09:00', @BaslangicTarihi = @Bugun, @BitisTarihi = @Bugun,
         @ToplamAdet = 20, @ReceteId = @ReceteId OUTPUT, @ReceteKalemId = @KalemId OUTPUT, @EklenenDoz = @Doz OUTPUT;
    IF @Doz <> 2 THROW 50099, N'DOĞRULAMA: 1 gün x 2 saat = 2 doz üretilmeli.', 1;
    IF (SELECT MinDozAraligiDk FROM dbo.ReceteKalem WHERE ReceteKalemId = @KalemId) <> 720
        THROW 50099, N'DOĞRULAMA: 09:00 ve 21:00 için güvenli aralık 720 dk olmalı.', 1;
    IF (SELECT EkleyenKullaniciId FROM dbo.Recete WHERE ReceteId = @ReceteId) <> 3
        THROW 50099, N'DOĞRULAMA: ekleyen yakın reçeteye yazılmalı.', 1;
    IF NOT EXISTS (SELECT 1 FROM dbo.Bildirim WHERE KullaniciId = 2 AND Mesaj LIKE N'%ilaç ekledi%')
        THROW 50099, N'DOĞRULAMA: hasta, yakınının eklediği ilaçtan haberdar olmalı.', 1;
IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
GO

BEGIN TRY
    DECLARE @G DATE = CAST(SYSDATETIME() AS DATE);
    EXEC dbo.sp_KendiIlacimiEkle @HastaId = 1, @IslemYapanKullaniciId = 3, @IlacId = 4, @DozMiktari = 1,
         @GunlukDozSayisi = 2, @Saatler = '09:00', @BaslangicTarihi = @G, @BitisTarihi = @G, @ToplamAdet = 20;
    THROW 50099, N'DOĞRULAMA: saat sayısı uyuşmazlığı reddedilmeli.', 1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() <> 50109 THROW;
    PRINT N'  Beklenen ret (doz saatleri): ' + ERROR_MESSAGE();
END CATCH
BEGIN TRY
    DECLARE @G2 DATE = CAST(SYSDATETIME() AS DATE);
    EXEC dbo.sp_KendiIlacimiEkle @HastaId = 1, @IslemYapanKullaniciId = 5, @IlacId = 4, @DozMiktari = 1,
         @GunlukDozSayisi = 1, @Saatler = '09:00', @BaslangicTarihi = @G2, @BitisTarihi = @G2, @ToplamAdet = 20;
    THROW 50099, N'DOĞRULAMA: ilgisiz kullanıcı ilaç eklememeli.', 1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() <> 50101 THROW;
    PRINT N'  Beklenen ret (ilaç ekleme yetkisi): ' + ERROR_MESSAGE();
END CATCH
PRINT N'  tamam';
GO

PRINT N'--- 4) 2026 aşı takvimi ---';
IF (SELECT COUNT(*) FROM dbo.AsiTanim WHERE AktifMi = 1) <> 20 THROW 50099, N'DOĞRULAMA: 2026 takviminde 20 doz olmalı.', 1;
IF NOT EXISTS (SELECT 1 FROM dbo.AsiTanim WHERE Kod = 'KKK' AND OnerilenAy = 9 AND DozEtiketi = N'EK DOZ' AND AktifMi = 1)
    THROW 50099, N'DOĞRULAMA: KKK 9. ay ek dozu olmalı.', 1;
IF NOT EXISTS (SELECT 1 FROM dbo.AsiTanim WHERE Kod = 'TD' AND OnerilenAy = 156 AND AktifMi = 1)
    THROW 50099, N'DOĞRULAMA: Td 13 yaş rapeli olmalı.', 1;
IF EXISTS (SELECT 1 FROM dbo.AsiKaydi a JOIN dbo.AsiTanim t ON t.AsiTanimId = a.AsiTanimId
           WHERE t.AktifMi = 0 AND a.Durum <> 'UYGULANDI')
    THROW 50099, N'DOĞRULAMA: pasif tanımın bekleyen plan satırı kalmamalı.', 1;
IF NOT EXISTS (SELECT 1 FROM dbo.vw_AsiTakvimiDetay WHERE HastaId = 3 AND AsiKod = 'VAR' AND DozSirasi = 1 AND TakipDurumu = 'GECIKTI')
    THROW 50099, N'DOĞRULAMA: Deniz''in suçiçeği I dozu gecikmiş görünmeli.', 1;
PRINT N'  tamam';
GO

PRINT N'--- 5) Aşı işaretleme ve hatırlatma (geri alınır) ---';
BEGIN TRANSACTION;
    DECLARE @AsiId INT, @n INT, @Bugun DATE = CAST(SYSDATETIME() AS DATE);
    SELECT @AsiId = a.AsiKaydiId FROM dbo.AsiKaydi a JOIN dbo.AsiTanim t ON t.AsiTanimId = a.AsiTanimId
    WHERE a.HastaId = 3 AND t.Kod = 'VAR' AND t.DozSirasi = 1;

    -- Hatırlatma: aşı 1 gün önce planlanmış gibi ayarlanır
    UPDATE dbo.AsiKaydi SET PlanlananTarih = DATEADD(DAY, -1, @Bugun), Durum = 'PLANLANDI' WHERE AsiKaydiId = @AsiId;
    EXEC dbo.sp_AsiBildirimleriUret @BildirimSayisi = @n OUTPUT;
    IF NOT EXISTS (SELECT 1 FROM dbo.Bildirim WHERE AsiKaydiId = @AsiId AND KullaniciId = 5 AND Tur = 'ASI')
        THROW 50099, N'DOĞRULAMA: veliye gecikme hatırlatması gitmeli.', 1;
    IF (SELECT Durum FROM dbo.AsiKaydi WHERE AsiKaydiId = @AsiId) <> 'GECIKTI'
        THROW 50099, N'DOĞRULAMA: geçmiş planlı aşı GECIKTI olmalı.', 1;
    EXEC dbo.sp_AsiBildirimleriUret @BildirimSayisi = @n OUTPUT;
    IF (SELECT COUNT(*) FROM dbo.Bildirim WHERE AsiKaydiId = @AsiId AND KullaniciId = 5) <> 1
        THROW 50099, N'DOĞRULAMA: aynı gün ikinci aşı hatırlatması üretilmemeli.', 1;

    EXEC dbo.sp_AsiUygulandiIsaretle @AsiKaydiId = @AsiId, @KullaniciId = 5, @UygulananTarih = @Bugun, @UygulayanKurum = N'Kadıköy ASM';
    IF (SELECT Durum FROM dbo.AsiKaydi WHERE AsiKaydiId = @AsiId) <> 'UYGULANDI' THROW 50099, N'DOĞRULAMA: veli aşıyı işaretleyebilmeli.', 1;
    EXEC dbo.sp_AsiGeriAl @AsiKaydiId = @AsiId, @KullaniciId = 5;
    IF (SELECT Durum FROM dbo.AsiKaydi WHERE AsiKaydiId = @AsiId) <> 'GECIKTI' THROW 50099, N'DOĞRULAMA: geri alınan geçmiş aşı GECIKTI olmalı.', 1;
IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
GO

BEGIN TRY
    DECLARE @A INT = (SELECT TOP (1) AsiKaydiId FROM dbo.AsiKaydi WHERE HastaId = 3 AND Durum <> 'UYGULANDI');
    EXEC dbo.sp_AsiUygulandiIsaretle @AsiKaydiId = @A, @KullaniciId = 3, @UygulananTarih = '2026-01-01';
    THROW 50099, N'DOĞRULAMA: ilgisiz kullanıcı aşı işaretlememeli.', 1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() <> 50111 THROW;
    PRINT N'  Beklenen ret (aşı yetkisi): ' + ERROR_MESSAGE();
END CATCH
BEGIN TRY
    DECLARE @A2 INT = (SELECT TOP (1) AsiKaydiId FROM dbo.AsiKaydi WHERE HastaId = 3 AND Durum <> 'UYGULANDI');
    DECLARE @Yarin DATE = DATEADD(DAY, 1, CAST(SYSDATETIME() AS DATE));
    EXEC dbo.sp_AsiUygulandiIsaretle @AsiKaydiId = @A2, @KullaniciId = 5, @UygulananTarih = @Yarin;
    THROW 50099, N'DOĞRULAMA: ileri tarihli uygulama reddedilmeli.', 1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() <> 50112 THROW;
    PRINT N'  Beklenen ret (ileri tarih): ' + ERROR_MESSAGE();
END CATCH
PRINT N'  tamam';
GO

PRINT N'--- 6) Resmi prospektüs belgesi yalnız ADMIN ---';
BEGIN TRANSACTION;
    DECLARE @Metin NVARCHAR(MAX) = REPLICATE(N'Kullanma talimatı örnek metni. ', 5);
    EXEC dbo.sp_ProspektusBelgeKaydet @IlacId = 4, @KullaniciId = 1, @BelgeTuru = 'KT', @Metin = @Metin,
         @MetinSha256 = '0000000000000000000000000000000000000000000000000000000000000000';
    IF NOT EXISTS (SELECT 1 FROM dbo.ProspektusBelge WHERE IlacId = 4) THROW 50099, N'DOĞRULAMA: ADMIN belge yükleyebilmeli.', 1;
IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
GO

BEGIN TRY
    DECLARE @M NVARCHAR(MAX) = REPLICATE(N'Kullanma talimatı örnek metni. ', 5);
    EXEC dbo.sp_ProspektusBelgeKaydet @IlacId = 4, @KullaniciId = 2, @BelgeTuru = 'KT', @Metin = @M,
         @MetinSha256 = '0000000000000000000000000000000000000000000000000000000000000000';
    THROW 50099, N'DOĞRULAMA: ADMIN olmayan belge yükleyememeli.', 1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() <> 50120 THROW;
    PRINT N'  Beklenen ret (belge yetkisi): ' + ERROR_MESSAGE();
END CATCH
PRINT N'  tamam';
GO

PRINT N'17_dogrulama_yakin_asi.sql: tüm kontroller geçti.';
GO
