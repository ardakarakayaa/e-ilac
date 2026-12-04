/* =====================================================================
   e-İlaç | 00 - Veritabanı oluşturma (GELİŞTİRME ORTAMI)
   DİKKAT: EIlacDB varsa silinip sıfırdan oluşturulur.
   Çalıştırma: npm run db:kur  (veya sqlcmd -i ile sırayla)
   ===================================================================== */
USE master;
GO

IF DB_ID(N'EIlacDB') IS NOT NULL
BEGIN
    ALTER DATABASE EIlacDB SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
    DROP DATABASE EIlacDB;
END
GO

CREATE DATABASE EIlacDB COLLATE Turkish_CI_AS;
GO

ALTER DATABASE EIlacDB SET RECOVERY SIMPLE;
ALTER DATABASE EIlacDB SET READ_COMMITTED_SNAPSHOT ON;
GO

USE EIlacDB;
GO

-- Operasyonel tablolar dbo şemasında, veri ambarı dw şemasında tutulur.
CREATE SCHEMA dw AUTHORIZATION dbo;
GO
