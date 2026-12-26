/* =====================================================================
   e-İlaç | 21 - Üye kaydı ve şifre sıfırlama
   Mevcut veritabanına uygulanabilir (npm run db:guncelle).
   ===================================================================== */
USE EIlacDB;
GO
SET NOCOUNT ON;

IF OBJECT_ID(N'dbo.SifreSifirlama', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.SifreSifirlama (
        SifreSifirlamaId INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_SifreSifirlama PRIMARY KEY,
        KullaniciId      INT            NOT NULL CONSTRAINT FK_SifreSifirlama_Kullanici REFERENCES dbo.Kullanici(KullaniciId),
        KodHash          VARCHAR(200)   NOT NULL,
        SonKullanma      DATETIME2(0)   NOT NULL,
        Deneme           TINYINT        NOT NULL CONSTRAINT DF_SifreSifirlama_Deneme DEFAULT (0),
        KullanildiMi     BIT            NOT NULL CONSTRAINT DF_SifreSifirlama_Kullanildi DEFAULT (0),
        OlusturmaZamani  DATETIME2(0)   NOT NULL CONSTRAINT DF_SifreSifirlama_Olusturma DEFAULT (SYSDATETIME()),
        CONSTRAINT CK_SifreSifirlama_Deneme CHECK (Deneme BETWEEN 0 AND 10)
    );
    CREATE INDEX IX_SifreSifirlama_Kullanici
        ON dbo.SifreSifirlama (KullaniciId, KullanildiMi, SonKullanma);
END
GO
