/* =====================================================================
   e-İlaç | 90 - (Opsiyonel) Gateway/servislerin bağlanacağı SQL login
   Parola sqlcmd değişkeni ile verilir, repoya yazılmaz:
     sqlcmd ... -v UYGULAMA_SIFRE="GucluBirParola!" -i 90_uygulama_login.sql
   npm run db:kur, .env içinde MSSQL_APP_PASSWORD doluysa bunu otomatik çalıştırır.
   Not: Instance'ta SQL Server Authentication (Mixed Mode) açık olmalıdır.
   ===================================================================== */
USE master;
GO
IF SUSER_ID(N'eilac_app') IS NULL
    CREATE LOGIN eilac_app WITH PASSWORD = N'$(UYGULAMA_SIFRE)', DEFAULT_DATABASE = EIlacDB, CHECK_POLICY = ON;
ELSE
    ALTER LOGIN eilac_app WITH PASSWORD = N'$(UYGULAMA_SIFRE)';
GO
USE EIlacDB;
GO
IF USER_ID(N'eilac_app') IS NULL
    CREATE USER eilac_app FOR LOGIN eilac_app;
ALTER ROLE rol_uygulama ADD MEMBER eilac_app;
GO
