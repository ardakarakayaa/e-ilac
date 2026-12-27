/* =====================================================================
   e-İlaç | 28 - TİTCK KÜB/KT indeksi
   Mevcut veritabanına uygulanabilir (npm run db:guncelle).
   PDF metni burada tutulmaz. İndeks ilaç adı, firma, tarih ve belge adresidir.
   İlk özet isteğinde yalnız o ilacın KT PDF'si alınır ve dbo.ProspektusBelge'ye yazılır.
   ===================================================================== */
USE EIlacDB;
GO
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
GO

IF COL_LENGTH(N'dbo.ProspektusBelge', N'KaynakUrl') IS NOT NULL
   AND COL_LENGTH(N'dbo.ProspektusBelge', N'KaynakUrl') < 1000
    ALTER TABLE dbo.ProspektusBelge ALTER COLUMN KaynakUrl NVARCHAR(500) NULL;
GO

IF OBJECT_ID(N'dbo.KubKtKaynak', N'U') IS NULL
CREATE TABLE dbo.KubKtKaynak (
    KaynakId         INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_KubKtKaynak PRIMARY KEY,
    KaynakAnahtar    CHAR(64)       NOT NULL CONSTRAINT UQ_KubKtKaynak_Anahtar UNIQUE,
    Ad               NVARCHAR(400)  NOT NULL,
    AdAnahtar        NVARCHAR(400)  NOT NULL,
    EtkenMadde       NVARCHAR(200)  NULL,
    Firma            NVARCHAR(250)  NULL,
    KubTarihi        DATE           NULL,
    KtTarihi         DATE           NULL,
    KubUrl           NVARCHAR(500)  NULL,
    KtUrl            NVARCHAR(500)  NULL,
    GuncellemeZamani DATETIME2(0)   NOT NULL CONSTRAINT DF_KubKtKaynak_Zaman DEFAULT (SYSDATETIME())
);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_KubKtKaynak_AdAnahtar' AND object_id = OBJECT_ID(N'dbo.KubKtKaynak'))
    CREATE NONCLUSTERED INDEX IX_KubKtKaynak_AdAnahtar ON dbo.KubKtKaynak (AdAnahtar) INCLUDE (KaynakId, Ad, Firma, KtTarihi, KtUrl, KubUrl);
GO

IF OBJECT_ID(N'dbo.KubKtEslesme', N'U') IS NULL
CREATE TABLE dbo.KubKtEslesme (
    IlacId         INT            NOT NULL CONSTRAINT PK_KubKtEslesme PRIMARY KEY
                                  CONSTRAINT FK_KubKtEslesme_Ilac REFERENCES dbo.Ilac(IlacId) ON DELETE CASCADE,
    KaynakId       INT            NOT NULL CONSTRAINT FK_KubKtEslesme_Kaynak REFERENCES dbo.KubKtKaynak(KaynakId),
    Skor           DECIMAL(5,4)   NOT NULL,
    EslesmeZamani  DATETIME2(0)   NOT NULL CONSTRAINT DF_KubKtEslesme_Zaman DEFAULT (SYSDATETIME()),
    CONSTRAINT CK_KubKtEslesme_Skor CHECK (Skor >= 0 AND Skor <= 1)
);
GO

IF OBJECT_ID(N'dbo.KubKtIndeksLog', N'U') IS NULL
CREATE TABLE dbo.KubKtIndeksLog (
    LogId            INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_KubKtIndeksLog PRIMARY KEY,
    KayitSayisi      INT            NOT NULL,
    BaslamaZamani    DATETIME2(0)   NOT NULL,
    BitisZamani      DATETIME2(0)   NOT NULL CONSTRAINT DF_KubKtIndeksLog_Bitis DEFAULT (SYSDATETIME()),
    Basarili         BIT            NOT NULL,
    Hata             NVARCHAR(400)  NULL
);
GO

PRINT N'28_kubkt.sql: KÜB/KT indeksi hazır.';
GO
