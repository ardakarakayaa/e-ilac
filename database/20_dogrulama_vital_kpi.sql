/* =====================================================================
   e-İlaç | 20 - Vital ölçüm ve KPI doğrulaması (19_vital_kpi.sql)
   08_ornek_veri.sql verisine göre yazılmıştır. Vital senaryoları transaction içinde çalışıp geri alınır.
   KPI yenileme yalnız dw şemasını (idempotent ETL) etkiler ve kalıcıdır. Beklenen sonuç tutmazsa 50099 hatası verir.

   Örnek veri: Ayşe (HastaId 1, KullaniciId 2), Mehmet (3, Ayşe'nin yakını, bildirim alır), Dr. Can (4, Ayşe'ye
   reçete yazdı), Elif (5, ilgisiz), Admin (1). Ayşe'nin son 14 günde NABIZ, KAN_SEKERI (2 kez 215) ve SISTOLIK
   (1 kez 158) ölçümleri var.
   ===================================================================== */
USE EIlacDB;
GO
SET NOCOUNT ON;

PRINT N'--- 1) Vital yazma yetkisi ---';
IF dbo.fn_VitalYazmaYetkisi(1, 2) <> 1 THROW 50099, N'DOĞRULAMA: hasta kendi ölçümünü girebilmeli.', 1;
IF dbo.fn_VitalYazmaYetkisi(1, 3) <> 1 THROW 50099, N'DOĞRULAMA: yakın ölçüm girebilmeli.', 1;
IF dbo.fn_VitalYazmaYetkisi(1, 1) <> 1 THROW 50099, N'DOĞRULAMA: ADMIN ölçüm girebilmeli.', 1;
IF dbo.fn_VitalYazmaYetkisi(1, 4) <> 0 THROW 50099, N'DOĞRULAMA: doktor ölçüm girmemeli (yalnız okur).', 1;
IF dbo.fn_VitalYazmaYetkisi(1, 5) <> 0 THROW 50099, N'DOĞRULAMA: ilgisiz kullanıcı ölçüm girmemeli.', 1;
PRINT N'  tamam';
GO

PRINT N'--- 2) Vital özet ---';
/* Taze kurulumda 08 örneği son 14 gündedir. db:guncelle ile gelen eski veritabanında aynı ölçümler
   14 günü geçmiş olabilir; özet yine de tablodaki gerçek sayılarla örtüşmelidir. */
DECLARE @Gun INT = 14;
IF NOT EXISTS (
    SELECT 1 FROM dbo.VitalOlcum
    WHERE HastaId = 1 AND OlcumZamani >= DATEADD(DAY, -14, SYSDATETIME())
)
    SET @Gun = 60;

SELECT Kod, OlcumSayisi, KritikSayisi, Ortalama, EnDusuk, EnYuksek, SonDeger, SonDurum, Degisim
FROM dbo.fn_HastaVitalOzet(1, @Gun);

IF (SELECT COUNT(*) FROM dbo.fn_HastaVitalOzet(1, @Gun)) <> (
    SELECT COUNT(DISTINCT VitalTurId) FROM dbo.VitalOlcum
    WHERE HastaId = 1 AND OlcumZamani >= DATEADD(DAY, -@Gun, SYSDATETIME())
)
    THROW 50099, N'DOĞRULAMA: vital özet, penceredeki ölçüm türleriyle aynı olmalıdır.', 1;

IF EXISTS (
    SELECT 1
    FROM dbo.fn_HastaVitalOzet(1, @Gun) z
    JOIN dbo.VitalTur t ON t.Kod = z.Kod
    WHERE z.OlcumSayisi <> (
            SELECT COUNT(*) FROM dbo.VitalOlcum v
            WHERE v.HastaId = 1 AND v.VitalTurId = t.VitalTurId
              AND v.OlcumZamani >= DATEADD(DAY, -@Gun, SYSDATETIME())
          )
       OR z.KritikSayisi <> (
            SELECT COUNT(*) FROM dbo.VitalOlcum v
            WHERE v.HastaId = 1 AND v.VitalTurId = t.VitalTurId
              AND v.OlcumZamani >= DATEADD(DAY, -@Gun, SYSDATETIME())
              AND (v.Deger < t.KritikAlt OR v.Deger > t.KritikUst)
          )
)
    THROW 50099, N'DOĞRULAMA: vital özet sayıları VitalOlcum ile uyuşmalı.', 1;

IF @Gun = 14 AND (SELECT COUNT(*) FROM dbo.fn_HastaVitalOzet(1, 14)) <> 3
    THROW 50099, N'DOĞRULAMA: Ayşe için 3 ölçüm türü (NABIZ, KAN_SEKERI, SISTOLIK) beklenir.', 1;
IF @Gun = 14 AND (SELECT KritikSayisi FROM dbo.fn_HastaVitalOzet(1, 14) WHERE Kod = 'KAN_SEKERI') < 2
    THROW 50099, N'DOĞRULAMA: kan şekerinde en az 2 kritik ölçüm beklenir.', 1;
IF EXISTS (SELECT 1 FROM dbo.fn_HastaVitalOzet(2, 30))
    THROW 50099, N'DOĞRULAMA: ölçümü olmayan hasta için özet boş olmalı.', 1;
PRINT N'  tamam';
GO

PRINT N'--- 3) Kritik ölçüm kaydı ve bildirim (geri alınır) ---';
BEGIN TRANSACTION;
    DECLARE @Id BIGINT, @Durum VARCHAR(10), @n INT, @Baslangic DATETIME2(0) = DATEADD(SECOND, -1, SYSDATETIME());
    EXEC dbo.sp_VitalOlcumKaydet @HastaId = 1, @KullaniciId = 2, @TurKod = 'KAN_SEKERI', @Deger = 250,
         @OlcumId = @Id OUTPUT, @Durum = @Durum OUTPUT, @BildirimSayisi = @n OUTPUT;
    SELECT N'Kritik ölçüm' AS Asama, @Id AS OlcumId, @Durum AS Durum, @n AS BildirimSayisi;
    SELECT KullaniciId, Mesaj FROM dbo.Bildirim WHERE Tur = 'VITAL' AND OlusturmaZamani >= @Baslangic;
    IF @Id IS NULL OR @Durum <> 'YUKSEK' THROW 50099, N'DOĞRULAMA: 250 mg/dL kan şekeri YUKSEK olarak kaydedilmeli.', 1;
    IF NOT EXISTS (SELECT 1 FROM dbo.Bildirim WHERE Tur = 'VITAL' AND KullaniciId = 3 AND OlusturmaZamani >= @Baslangic)
        THROW 50099, N'DOĞRULAMA: kritik ölçüm yakına bildirilmeli.', 1;
    IF NOT EXISTS (SELECT 1 FROM dbo.Bildirim WHERE Tur = 'VITAL' AND KullaniciId = 4 AND OlusturmaZamani >= @Baslangic)
        THROW 50099, N'DOĞRULAMA: kritik ölçüm hastanın doktoruna bildirilmeli.', 1;
    IF EXISTS (SELECT 1 FROM dbo.Bildirim WHERE Tur = 'VITAL' AND KullaniciId = 2 AND OlusturmaZamani >= @Baslangic)
        THROW 50099, N'DOĞRULAMA: ölçümü giren kendine bildirim almamalı.', 1;

    -- Normal ölçüm bildirim üretmez; yakın da ölçüm girebilir
    DECLARE @Id2 BIGINT, @Durum2 VARCHAR(10), @n2 INT;
    EXEC dbo.sp_VitalOlcumKaydet @HastaId = 1, @KullaniciId = 3, @TurKod = 'NABIZ', @Deger = 76, @Kaynak = 'CIHAZ',
         @Notlar = N'sabah', @OlcumId = @Id2 OUTPUT, @Durum = @Durum2 OUTPUT, @BildirimSayisi = @n2 OUTPUT;
    IF @Durum2 <> 'NORMAL' OR @n2 <> 0 THROW 50099, N'DOĞRULAMA: normal ölçüm bildirim üretmemeli.', 1;
    IF NOT EXISTS (SELECT 1 FROM dbo.VitalOlcum WHERE OlcumId = @Id2 AND Kaynak = 'CIHAZ' AND Notlar = N'sabah')
        THROW 50099, N'DOĞRULAMA: kaynak ve not kaydedilmeli.', 1;
IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
PRINT N'  tamam';
GO

PRINT N'--- 4) Vital ret senaryoları (kayıt değiştirmez) ---';
BEGIN TRY
    EXEC dbo.sp_VitalOlcumKaydet @HastaId = 999, @KullaniciId = 1, @TurKod = 'NABIZ', @Deger = 80;
    THROW 50099, N'DOĞRULAMA: olmayan hasta reddedilmeli.', 1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() <> 50140 THROW;
    PRINT N'  Beklenen ret (hasta yok): ' + ERROR_MESSAGE();
END CATCH
BEGIN TRY
    EXEC dbo.sp_VitalOlcumKaydet @HastaId = 1, @KullaniciId = 4, @TurKod = 'NABIZ', @Deger = 80;
    THROW 50099, N'DOĞRULAMA: doktor ölçüm girememeli.', 1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() <> 50141 THROW;
    PRINT N'  Beklenen ret (yetki): ' + ERROR_MESSAGE();
END CATCH
BEGIN TRY
    EXEC dbo.sp_VitalOlcumKaydet @HastaId = 1, @KullaniciId = 2, @TurKod = 'KOLESTEROL', @Deger = 180;
    THROW 50099, N'DOĞRULAMA: tanımsız tür reddedilmeli.', 1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() <> 50142 THROW;
    PRINT N'  Beklenen ret (tür): ' + ERROR_MESSAGE();
END CATCH
BEGIN TRY
    EXEC dbo.sp_VitalOlcumKaydet @HastaId = 1, @KullaniciId = 2, @TurKod = 'ATES', @Deger = 375;
    THROW 50099, N'DOĞRULAMA: makul olmayan değer reddedilmeli.', 1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() <> 50143 THROW;
    PRINT N'  Beklenen ret (değer): ' + ERROR_MESSAGE();
END CATCH
BEGIN TRY
    DECLARE @Gelecek DATETIME2(0) = DATEADD(HOUR, 2, SYSDATETIME());
    EXEC dbo.sp_VitalOlcumKaydet @HastaId = 1, @KullaniciId = 2, @TurKod = 'NABIZ', @Deger = 80, @OlcumZamani = @Gelecek;
    THROW 50099, N'DOĞRULAMA: gelecekteki ölçüm zamanı reddedilmeli.', 1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() <> 50144 THROW;
    PRINT N'  Beklenen ret (zaman): ' + ERROR_MESSAGE();
END CATCH
PRINT N'  tamam';
GO

PRINT N'--- 5) KPI yenileme ve pano ---';
DECLARE @Satir INT;
EXEC dbo.sp_KpiYenile @Gun = 35, @YuklenenSatir = @Satir OUTPUT;
SELECT N'KPI yenileme' AS Asama, @Satir AS YuklenenSatir;
SELECT * FROM dw.vw_KpiPanosu;
SELECT * FROM dbo.fn_KpiDurumu();
IF ISNULL(@Satir, 0) <= 0 THROW 50099, N'DOĞRULAMA: ETL satır yüklemeli.', 1;
IF (SELECT TedaviUyumOrani FROM dw.vw_KpiPanosu) IS NULL
    THROW 50099, N'DOĞRULAMA: KPI panosunda tedavi uyum oranı dolu olmalı.', 1;
IF (SELECT GuncelMi FROM dbo.fn_KpiDurumu()) <> 1
    THROW 50099, N'DOĞRULAMA: yenilemeden sonra KPI verisi güncel görünmeli.', 1;
BEGIN TRY
    EXEC dbo.sp_KpiYenile @Gun = 0;
    THROW 50099, N'DOĞRULAMA: geçersiz gün sayısı reddedilmeli.', 1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() <> 50146 THROW;
    PRINT N'  Beklenen ret (gün): ' + ERROR_MESSAGE();
END CATCH
PRINT N'  tamam';
GO

PRINT N'20_dogrulama_vital_kpi.sql: tüm senaryolar geçti.';
GO
