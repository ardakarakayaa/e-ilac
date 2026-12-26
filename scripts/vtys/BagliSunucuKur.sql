/* SSAS küpünü SQL Server'a bağlar. sqlcmd -E ile çalıştırın. */
USE master;
GO
IF EXISTS (SELECT 1 FROM sys.servers WHERE name = N'EILAC_SSAS')
    EXEC master.dbo.sp_dropserver @server = N'EILAC_SSAS', @droplogins = 'droplogins';
GO
EXEC master.dbo.sp_addlinkedserver
    @server = N'EILAC_SSAS',
    @srvproduct = N'',
    @provider = N'MSOLAP',
    @datasrc = N'localhost',
    @catalog = N'EIlacOLAP';
GO
EXEC master.dbo.sp_addlinkedsrvlogin
    @rmtsrvname = N'EILAC_SSAS',
    @useself = N'True',
    @locallogin = NULL,
    @rmtuser = NULL,
    @rmtpassword = NULL;
GO
EXEC master.dbo.sp_serveroption @server = N'EILAC_SSAS', @optname = N'data access', @optvalue = N'true';
GO
IF NOT EXISTS (SELECT 1 FROM sys.server_principals WHERE name = N'NT SERVICE\MSSQLServerOLAPService')
    CREATE LOGIN [NT SERVICE\MSSQLServerOLAPService] FROM WINDOWS;
GO
USE EIlacDB;
GO
IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'NT SERVICE\MSSQLServerOLAPService')
    CREATE USER [NT SERVICE\MSSQLServerOLAPService] FOR LOGIN [NT SERVICE\MSSQLServerOLAPService];
ALTER ROLE db_datareader ADD MEMBER [NT SERVICE\MSSQLServerOLAPService];
GRANT SELECT ON SCHEMA::dw TO [NT SERVICE\MSSQLServerOLAPService];
GO
PRINT N'EILAC_SSAS bağlı sunucusu hazır.';
GO
