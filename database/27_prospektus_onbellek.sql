/* =====================================================================
   e-İlaç | 27 - Üretilmiş prospektüs özetini dbo.Prospektus listesine yaz
   Mevcut veritabanına uygulanabilir (npm run db:guncelle).
   Aç/tok alanında BELIRTILMEMIS saklanır; üretilmiş satır TİTCK kaydının üzerine yazılmaz.
   ===================================================================== */
USE EIlacDB;
GO
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
GO

IF COL_LENGTH(N'dbo.Prospektus', N'AclikTokluk') IS NOT NULL
   AND COL_LENGTH(N'dbo.Prospektus', N'AclikTokluk') < 16
    ALTER TABLE dbo.Prospektus ALTER COLUMN AclikTokluk VARCHAR(16) NOT NULL;
GO

IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_Prospektus_AclikTokluk' AND parent_object_id = OBJECT_ID(N'dbo.Prospektus'))
    ALTER TABLE dbo.Prospektus DROP CONSTRAINT CK_Prospektus_AclikTokluk;
GO

ALTER TABLE dbo.Prospektus ADD CONSTRAINT CK_Prospektus_AclikTokluk
    CHECK (AclikTokluk IN ('AC', 'TOK', 'FARKETMEZ', 'BELIRTILMEMIS'));
GO

/* Daha önce üretilmiş özetleri, resmi satırı olmayan ilaçlar için listeye al. */
;WITH SonOzet AS (
    SELECT IlacId, OzetJson,
           ROW_NUMBER() OVER (PARTITION BY IlacId ORDER BY OlusturmaZamani DESC, OzetId DESC) AS sira
    FROM dbo.ProspektusOzet
)
INSERT INTO dbo.Prospektus (IlacId, Endikasyon, KullanimSekli, AclikTokluk, YanEtkiler, Uyarilar, Kaynak, GuncellemeZamani)
SELECT s.IlacId,
       LEFT(COALESCE(NULLIF(LTRIM(RTRIM(JSON_VALUE(s.OzetJson, '$.neIcinKullanilir'))), N''),
                     NULLIF(LTRIM(RTRIM(JSON_VALUE(s.OzetJson, '$.nasilKullanilir'))), N'')), 1000),
       LEFT(COALESCE(NULLIF(LTRIM(RTRIM(JSON_VALUE(s.OzetJson, '$.nasilKullanilir'))), N''),
                     NULLIF(LTRIM(RTRIM(JSON_VALUE(s.OzetJson, '$.neIcinKullanilir'))), N'')), 1000),
       CASE JSON_VALUE(s.OzetJson, '$.acTok')
            WHEN 'AC' THEN 'AC' WHEN 'TOK' THEN 'TOK' WHEN 'FARKETMEZ' THEN 'FARKETMEZ'
            ELSE 'BELIRTILMEMIS' END,
       LEFT((
            SELECT STRING_AGG(CONVERT(NVARCHAR(400), j.value), N', ')
            FROM OPENJSON(s.OzetJson, '$.sikYanEtkiler') j
       ), 1000),
       LEFT((
            SELECT STRING_AGG(CONVERT(NVARCHAR(400), j.value), N' ')
            FROM OPENJSON(s.OzetJson, '$.onemliUyarilar') j
       ), 1000),
       N'Üretilmiş özet',
       SYSDATETIME()
FROM SonOzet s
WHERE s.sira = 1
  AND NOT EXISTS (SELECT 1 FROM dbo.Prospektus p WHERE p.IlacId = s.IlacId)
  AND COALESCE(NULLIF(LTRIM(RTRIM(JSON_VALUE(s.OzetJson, '$.neIcinKullanilir'))), N''),
               NULLIF(LTRIM(RTRIM(JSON_VALUE(s.OzetJson, '$.nasilKullanilir'))), N'')) IS NOT NULL;
GO

PRINT N'27_prospektus_onbellek.sql: üretilmiş özetler dbo.Prospektus listesine alındı.';
GO
