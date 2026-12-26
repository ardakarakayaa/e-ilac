/* =====================================================================
   e-İlaç | 23 - Örnek vital ölçümleri son 14 güne çeker
   08_ornek_veri.sql kurulum anına göre yazar. Veritabanı günler sonra
   doğrulanınca 20_dogrulama_vital_kpi.sql 14 günlük pencerede 3 tür bekler.
   Bu script Ayşe'nin NABIZ / KAN_SEKERI / SISTOLIK örneklerini yeniler.
   Kullanıcının sonradan girdiği ölçümlere dokunmaz.
   ===================================================================== */
USE EIlacDB;
GO
SET NOCOUNT ON;

DECLARE @Tur TABLE (VitalTurId TINYINT PRIMARY KEY);
INSERT INTO @Tur (VitalTurId) VALUES (1), (2), (3);

/* Eski cihaz örnekleri: Ayşe, kaynak CIHAZ, son 14 günün dışında kalan üç tür. */
DELETE FROM dbo.VitalOlcum
WHERE HastaId = 1
  AND Kaynak = 'CIHAZ'
  AND VitalTurId IN (SELECT VitalTurId FROM @Tur)
  AND OlcumZamani < DATEADD(DAY, -14, SYSDATETIME());

;WITH G AS (SELECT TOP (14) ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) - 1 AS n FROM sys.all_objects)
INSERT INTO dbo.VitalOlcum (HastaId, VitalTurId, Deger, OlcumZamani, Kaynak)
SELECT 1, v.VitalTurId,
       CASE v.VitalTurId WHEN 1 THEN 72 + (G.n * 7) % 15
                         WHEN 2 THEN CASE WHEN G.n IN (3, 9) THEN 215 ELSE 115 + (G.n * 11) % 40 END
                         WHEN 3 THEN CASE WHEN G.n = 5 THEN 158 ELSE 122 + (G.n * 5) % 14 END END,
       DATEADD(HOUR, 8, CAST(DATEADD(DAY, -G.n, CAST(SYSDATETIME() AS DATE)) AS DATETIME2(0))),
       'CIHAZ'
FROM G
CROSS JOIN (VALUES (1), (2), (3)) v(VitalTurId)
WHERE NOT EXISTS (
    SELECT 1 FROM dbo.VitalOlcum o
    WHERE o.HastaId = 1
      AND o.VitalTurId = v.VitalTurId
      AND o.Kaynak = 'CIHAZ'
      AND CAST(o.OlcumZamani AS DATE) = CAST(DATEADD(DAY, -G.n, SYSDATETIME()) AS DATE)
);

PRINT N'23_ornek_vital_yenile.sql: Ayşe örnek vital ölçümleri son 14 güne alındı.';
GO
