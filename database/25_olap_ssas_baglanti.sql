/* =====================================================================
   e-İlaç | 25 - SSAS küp bağlantısı, OLAP okuma yordamı, ER diyagram tablosu
   Küp yoksa yordam anlaşılır hata verir; uygulama katmanı Adomd yedeğine düşebilir.
   Yordam yıl, vital ve bölge olmak üzere üç sonuç kümesi döner.
   ===================================================================== */
USE EIlacDB;
GO

IF OBJECT_ID(N'dbo.sysdiagrams', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.sysdiagrams (
        name          SYSNAME NOT NULL,
        principal_id  INT     NOT NULL,
        diagram_id    INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_sysdiagrams PRIMARY KEY,
        version       INT     NULL,
        definition    VARBINARY(MAX) NULL,
        CONSTRAINT UK_principal_name UNIQUE (principal_id, name)
    );
    EXEC sys.sp_addextendedproperty
        @name = N'microsoft_database_tools_support', @value = 1,
        @level0type = N'SCHEMA', @level0name = N'dbo',
        @level1type = N'TABLE',  @level1name = N'sysdiagrams';
END
GO

/* SSAS DSV tabloları dbo üzerinden okur; dw nesnelerine eşanlam. */
DECLARE @t SYSNAME, @sql NVARCHAR(300);
DECLARE c CURSOR LOCAL FAST_FORWARD FOR
    SELECT v FROM (VALUES
        (N'DimTarih'),(N'DimHasta'),(N'DimIlac'),(N'DimBolge'),(N'DimVital'),
        (N'FactDozUyum'),(N'FactIlacTalep'),(N'FactVitalOlcum'),(N'FactAsiTakip')) x(v);
OPEN c;
FETCH NEXT FROM c INTO @t;
WHILE @@FETCH_STATUS = 0
BEGIN
    IF OBJECT_ID(N'dbo.' + @t, N'SN') IS NULL
    BEGIN
        SET @sql = N'CREATE SYNONYM dbo.' + QUOTENAME(@t) + N' FOR dw.' + QUOTENAME(@t) + N';';
        EXEC sys.sp_executesql @sql;
    END
    FETCH NEXT FROM c INTO @t;
END
CLOSE c; DEALLOCATE c;
GO

CREATE OR ALTER VIEW dw.vw_BoyutOzeti
AS
SELECT N'DimTarih' AS Boyut, COUNT(*) AS Satir FROM dw.DimTarih
UNION ALL SELECT N'DimHasta', COUNT(*) FROM dw.DimHasta
UNION ALL SELECT N'DimIlac',  COUNT(*) FROM dw.DimIlac
UNION ALL SELECT N'DimBolge', COUNT(*) FROM dw.DimBolge
UNION ALL SELECT N'DimVital', COUNT(*) FROM dw.DimVital;
GO

/* Windows kimliğiyle OPENQUERY çalışır. Uygulama login'i SQL olduğu için
   servis katmanı gerekirse Adomd yedeğine düşer. Üç sonuç: yıl, vital, bölge. */
CREATE OR ALTER PROCEDURE dbo.sp_OlapKupuOku
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT EXISTS (SELECT 1 FROM sys.servers WHERE name = N'EILAC_SSAS')
        THROW 50250, N'SSAS bağlı sunucusu (EILAC_SSAS) yok. scripts/vtys kurulumunu çalıştırın.', 1;

    DECLARE @sql NVARCHAR(MAX) = N'
    SELECT *
    FROM OPENQUERY(EILAC_SSAS, ''
      SELECT {
        [Measures].[PlanlananDoz],
        [Measures].[ZamanindaAlinan],
        [Measures].[UyumOrani],
        [Measures].[GecikmeOrtalamasi],
        [Measures].[TalepSayisi],
        [Measures].[KarsilanmayanSayisi],
        [Measures].[KarsilanmamaOrani],
        [Measures].[OlcumSayisi],
        [Measures].[KritikSayisi],
        [Measures].[KritikOlcumOrani]
      } ON COLUMNS,
      NON EMPTY [DimTarih].[Yil].[Yil].MEMBERS ON ROWS
      FROM [EIlac]
    '');';
    EXEC sys.sp_executesql @sql;

    SET @sql = N'
    SELECT *
    FROM OPENQUERY(EILAC_SSAS, ''
      SELECT { [Measures].[OlcumSayisi], [Measures].[KritikSayisi] } ON COLUMNS,
      NON EMPTY [DimVital].[Ad].[Ad].MEMBERS ON ROWS
      FROM [EIlac]
    '');';
    EXEC sys.sp_executesql @sql;

    SET @sql = N'
    SELECT *
    FROM OPENQUERY(EILAC_SSAS, ''
      SELECT { [Measures].[TalepSayisi], [Measures].[KarsilanmayanSayisi] } ON COLUMNS,
      NON EMPTY [DimBolge].[Il].[Il].MEMBERS ON ROWS
      FROM [EIlac]
    '');';
    EXEC sys.sp_executesql @sql;
END;
GO

GRANT SELECT ON dw.vw_BoyutOzeti TO rol_uygulama;
GRANT SELECT ON dw.vw_VitalKupu TO rol_uygulama;
GRANT EXECUTE ON dbo.sp_OlapKupuOku TO rol_uygulama;
GO

PRINT N'25_olap_ssas_baglanti.sql: OLAP okuma yordamı ve boyut özeti hazır.';
GO
