/* =====================================================================
   e-İlaç | 29 - Hasta / yetkili yakının ilaç kaydını listeden kaldırması
   Uygulama rolünde DELETE yok (07_guvenlik.sql). Kayıt silinmez:
   ReceteKalem.AktifMi = 0 olur, bekleyen dozlar IPTAL edilir.
   Tekrar çalıştırılabilir.
   ===================================================================== */
USE EIlacDB;
GO

CREATE OR ALTER PROCEDURE dbo.sp_IlacKaydiniKaldir
    @HastaId               INT,
    @IslemYapanKullaniciId INT,
    @ReceteKalemId         INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Hasta WHERE HastaId = @HastaId)
        THROW 50100, N'Hasta bulunamadı.', 1;
    IF dbo.fn_IlacEklemeYetkisi(@HastaId, @IslemYapanKullaniciId) = 0
        THROW 50101, N'Bu hastanın ilaç listesini değiştirme yetkiniz yok.', 1;

    DECLARE @IlacAd NVARCHAR(200);
    SELECT @IlacAd = i.Ad
    FROM dbo.ReceteKalem k
    JOIN dbo.Recete r ON r.ReceteId = k.ReceteId
    JOIN dbo.Ilac i ON i.IlacId = k.IlacId
    WHERE k.ReceteKalemId = @ReceteKalemId AND r.HastaId = @HastaId AND k.AktifMi = 1;

    IF @IlacAd IS NULL
        THROW 50110, N'İlaç kaydı bulunamadı veya zaten kaldırılmış.', 1;

    BEGIN TRANSACTION;
        UPDATE dbo.ReceteKalem SET AktifMi = 0 WHERE ReceteKalemId = @ReceteKalemId;
        UPDATE dbo.DozPlani
           SET Durum = 'IPTAL', GuncellemeZamani = SYSDATETIME()
         WHERE ReceteKalemId = @ReceteKalemId AND Durum = 'BEKLIYOR';
    COMMIT;

    SELECT @ReceteKalemId AS ReceteKalemId, @IlacAd AS IlacAd;
END;
GO
