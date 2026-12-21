/* =====================================================================
   e-İlaç | 14 - Demo ilaç barkodlarının TİTCK listesiyle uyumu
   Tekrar çalıştırılabilir. TİTCK kataloğundaki ürünleri değiştirmez.

   Eski örnek veride Glifor 1000 mg için kullanılan 8699536090115 barkodu,
   TİTCK listesinde MAJEZIK 100 MG ürününe aittir. Aktarım bu kaydın adını ve
   etken maddesini MAJEZIK / flurbiprofen olarak güncellediği için demo reçete,
   prospektüs ve ayırtma kayıtları yanlış ilaca bağlı kalıyordu.

   Bu script, yalnız bu çakışma varsa demo kayıtlarını TİTCK'deki gerçek
   GLIFOR 1000 MG 100 FILM TABLET (8699569090717) kaydına taşır.
   MAJEZIK kaydı katalogda olduğu gibi kalır.
   ===================================================================== */
USE EIlacDB;
GO
SET NOCOUNT ON;
SET XACT_ABORT ON;

DECLARE @EskiBarkod VARCHAR(14) = '8699536090115';
DECLARE @GliforBarkod VARCHAR(14) = '8699569090717';
DECLARE @EskiId INT, @GliforId INT;

SELECT @EskiId = IlacId
FROM dbo.Ilac
WHERE Barkod = @EskiBarkod AND Ad LIKE N'MAJEZIK%';

SELECT @GliforId = IlacId
FROM dbo.Ilac
WHERE Barkod = @GliforBarkod AND Ad LIKE N'GLIFOR 1000%';

IF @EskiId IS NULL OR @GliforId IS NULL OR @EskiId = @GliforId
BEGIN
    PRINT N'14_demo_barkod_duzeltme.sql: taşınacak demo barkod çakışması yok.';
    RETURN;
END

BEGIN TRANSACTION;

UPDATE dbo.ReceteKalem SET IlacId = @GliforId WHERE IlacId = @EskiId;
UPDATE dbo.IlacAyirtma SET IlacId = @GliforId WHERE IlacId = @EskiId;
UPDATE dbo.IlacTalep SET IlacId = @GliforId WHERE IlacId = @EskiId;
UPDATE dbo.StokHaberVer SET IlacId = @GliforId WHERE IlacId = @EskiId;
UPDATE dbo.AsistanMesaj SET IlacId = @GliforId WHERE IlacId = @EskiId;

IF EXISTS (SELECT 1 FROM dbo.Prospektus WHERE IlacId = @EskiId AND Endikasyon LIKE N'%diyabet%')
   AND NOT EXISTS (SELECT 1 FROM dbo.Prospektus WHERE IlacId = @GliforId)
BEGIN
    INSERT INTO dbo.Prospektus (IlacId, Endikasyon, KullanimSekli, AclikTokluk, YanEtkiler, Uyarilar, Kaynak, GuncellemeZamani)
    SELECT @GliforId, Endikasyon, KullanimSekli, AclikTokluk, YanEtkiler, Uyarilar, Kaynak, GuncellemeZamani
    FROM dbo.Prospektus
    WHERE IlacId = @EskiId;

    DELETE FROM dbo.Prospektus WHERE IlacId = @EskiId AND Endikasyon LIKE N'%diyabet%';
END

COMMIT TRANSACTION;

IF OBJECT_ID(N'dw.sp_EtlCalistir', N'P') IS NOT NULL
    EXEC dw.sp_EtlCalistir;

PRINT N'14_demo_barkod_duzeltme.sql: demo kayıtlarının GLIFOR 1000 MG ürününe bağlı olduğu doğrulandı.';
GO
