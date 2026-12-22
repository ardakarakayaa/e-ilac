/* =====================================================================
   e-İlaç | 18 - İlaçRadar eczacı onayı için eczacı kullanıcısı, eczacı-eczane bağlantısı ve Manisa eczaneleri
   Tekrar çalıştırılabilir. Mevcut verileri silmez.
   16_yakin_asi_ilac_tanima.sql sonrasında çalışır.

   dbo.EczaneCalisan : eczacı kullanıcısını çalıştığı eczaneye bağlar.
     - Bir eczanede birden fazla eczacı olabilir.
     - Bir eczacının aynı anda tek aktif eczanesi olur (AktifMi = 1 için KullaniciId üzerinde filtered unique index).
     - Eczacı başka eczaneye geçince eski kayıt AktifMi = 0 olarak kalır; geçmiş silinmez.
     - Bağlanan kullanıcı ECZACI rolünde olmalıdır (tr_EczaneCalisan_Rol).

   Örnek veri:
     - Manisa'da 6 eczane (ECZ-45-001 ... ECZ-45-006)
     - ECZACI rolünde 2 kullanıcı: eczaci@eilac.local ve eczaci2@eilac.local (demo parola diğer örnek kullanıcılarla aynı)
     - İki eczacı ECZ-45-001'de aktif; eczaci@eilac.local için ECZ-45-002'de geçmiş (pasif) kayıt
   ===================================================================== */
USE EIlacDB;
GO
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

IF OBJECT_ID(N'dbo.EczaneCalisan', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.EczaneCalisan (
        EczaneCalisanId  INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_EczaneCalisan PRIMARY KEY,
        KullaniciId      INT  NOT NULL CONSTRAINT FK_EczaneCalisan_Kullanici REFERENCES dbo.Kullanici(KullaniciId),
        EczaneId         INT  NOT NULL CONSTRAINT FK_EczaneCalisan_Eczane REFERENCES dbo.Eczane(EczaneId),
        AktifMi          BIT  NOT NULL CONSTRAINT DF_EczaneCalisan_AktifMi DEFAULT (1),
        BaslangicTarihi  DATE NOT NULL CONSTRAINT DF_EczaneCalisan_Baslangic DEFAULT (CAST(SYSDATETIME() AS DATE))
    );
END
GO

/* Bir eczacının aynı anda tek aktif eczanesi olabilir. Pasif geçmiş kayıtlar bu kısıta girmez. */
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_EczaneCalisan_AktifKullanici' AND object_id = OBJECT_ID(N'dbo.EczaneCalisan'))
    CREATE UNIQUE NONCLUSTERED INDEX UX_EczaneCalisan_AktifKullanici
        ON dbo.EczaneCalisan (KullaniciId)
        WHERE AktifMi = 1;
GO

/* Eczanenin aktif çalışanlarını listelemek için. */
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_EczaneCalisan_Eczane' AND object_id = OBJECT_ID(N'dbo.EczaneCalisan'))
    CREATE NONCLUSTERED INDEX IX_EczaneCalisan_Eczane
        ON dbo.EczaneCalisan (EczaneId, AktifMi)
        INCLUDE (KullaniciId, BaslangicTarihi);
GO

CREATE OR ALTER TRIGGER dbo.tr_EczaneCalisan_Rol
ON dbo.EczaneCalisan
AFTER INSERT, UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN dbo.Kullanici k ON k.KullaniciId = i.KullaniciId
        JOIN dbo.Rol r ON r.RolId = k.RolId
        WHERE r.Kod <> 'ECZACI'
    )
    BEGIN
        THROW 50130, N'Eczane çalışanı olarak yalnız ECZACI rolündeki kullanıcı bağlanabilir.', 1;
    END
END
GO

/* Manisa eczaneleri. Kod biçimi mevcut eczanelerle aynı: ECZ-<plaka>-<sıra>. */
INSERT INTO dbo.Eczane (IlacRadarRefId, Ad, Il, Ilce, Enlem, Boylam, Telefon, NobetciMi, GuvenSkoru)
SELECT v.IlacRadarRefId, v.Ad, v.Il, v.Ilce, v.Enlem, v.Boylam, v.Telefon, v.NobetciMi, v.GuvenSkoru
FROM (VALUES
    ('ECZ-45-001', N'Şehzadeler Eczanesi', N'Manisa', N'Şehzadeler', CAST(38.619100 AS DECIMAL(9,6)), CAST(27.428900 AS DECIMAL(9,6)), '02362310001', CAST(1 AS BIT), CAST(4.70 AS DECIMAL(3,2))),
    ('ECZ-45-002', N'Yunusemre Eczanesi',  N'Manisa', N'Yunusemre',  CAST(38.612500 AS DECIMAL(9,6)), CAST(27.405300 AS DECIMAL(9,6)), '02362310002', CAST(0 AS BIT), CAST(4.40 AS DECIMAL(3,2))),
    ('ECZ-45-003', N'Akhisar Eczanesi',    N'Manisa', N'Akhisar',    CAST(38.918600 AS DECIMAL(9,6)), CAST(27.840200 AS DECIMAL(9,6)), '02364140003', CAST(0 AS BIT), CAST(4.20 AS DECIMAL(3,2))),
    ('ECZ-45-004', N'Turgutlu Eczanesi',   N'Manisa', N'Turgutlu',   CAST(38.495600 AS DECIMAL(9,6)), CAST(27.699700 AS DECIMAL(9,6)), '02363130004', CAST(1 AS BIT), CAST(4.60 AS DECIMAL(3,2))),
    ('ECZ-45-005', N'Salihli Eczanesi',    N'Manisa', N'Salihli',    CAST(38.482600 AS DECIMAL(9,6)), CAST(28.139200 AS DECIMAL(9,6)), '02367140005', CAST(0 AS BIT), CAST(NULL AS DECIMAL(3,2))),
    ('ECZ-45-006', N'Soma Eczanesi',       N'Manisa', N'Soma',       CAST(39.185500 AS DECIMAL(9,6)), CAST(27.609400 AS DECIMAL(9,6)), '02366120006', CAST(0 AS BIT), CAST(4.10 AS DECIMAL(3,2)))
) AS v (IlacRadarRefId, Ad, Il, Ilce, Enlem, Boylam, Telefon, NobetciMi, GuvenSkoru)
WHERE NOT EXISTS (SELECT 1 FROM dbo.Eczane e WHERE e.IlacRadarRefId = v.IlacRadarRefId);
GO

/* ECZACI rolündeki örnek kullanıcılar. Parola özeti 08_ornek_veri.sql ile aynıdır (demo parola). */
DECLARE @Hash VARCHAR(200) = '$2b$10$6ORlzoZi0RWpmrGfGlIpKuPE9ngFx0qXPF/K/Zv6w0pggWDPzggr6';
DECLARE @EczaciRolId TINYINT = (SELECT RolId FROM dbo.Rol WHERE Kod = 'ECZACI');

INSERT INTO dbo.Kullanici (RolId, Ad, Soyad, Eposta, Telefon, SifreHash)
SELECT @EczaciRolId, v.Ad, v.Soyad, v.Eposta, v.Telefon, @Hash
FROM (VALUES
    (N'Zeynep', N'Aydın', 'eczaci@eilac.local',  '05360001122'),
    (N'Emre',   N'Kaya',  'eczaci2@eilac.local', '05360003344')
) AS v (Ad, Soyad, Eposta, Telefon)
WHERE NOT EXISTS (SELECT 1 FROM dbo.Kullanici k WHERE k.Eposta = v.Eposta);
GO

/* Eczacı-eczane bağlantıları. Kullanıcı zaten bir kayda sahipse örnek bağlantı yeniden eklenmez. */
INSERT INTO dbo.EczaneCalisan (KullaniciId, EczaneId, AktifMi, BaslangicTarihi)
SELECT k.KullaniciId, e.EczaneId, v.AktifMi, v.BaslangicTarihi
FROM (VALUES
    ('eczaci@eilac.local',  'ECZ-45-002', CAST(0 AS BIT), CAST('2025-01-15' AS DATE)),
    ('eczaci@eilac.local',  'ECZ-45-001', CAST(1 AS BIT), CAST('2026-03-01' AS DATE)),
    ('eczaci2@eilac.local', 'ECZ-45-001', CAST(1 AS BIT), CAST('2026-06-01' AS DATE))
) AS v (Eposta, IlacRadarRefId, AktifMi, BaslangicTarihi)
JOIN dbo.Kullanici k ON k.Eposta = v.Eposta
JOIN dbo.Eczane e ON e.IlacRadarRefId = v.IlacRadarRefId
WHERE NOT EXISTS (SELECT 1 FROM dbo.EczaneCalisan c WHERE c.KullaniciId = k.KullaniciId);
GO

/* Eczacı, verilen eczane adına işlem yapabilir mi? (ayırtma onayı ve teslim)
   1: kullanıcı aktif, rolü ECZACI ve bu eczanede AktifMi = 1 bağlantısı var.
   0: diğer tüm durumlar.
   Pasif bağlantı (eczacının ayrıldığı eczane) yetki vermez.
   ADMIN dahil diğer roller 0 döner: eczane çalışanı yalnız ECZACI olabilir ve
   onay, işlemin yapıldığı eczanenin aktif eczacısına aittir. */
CREATE OR ALTER FUNCTION dbo.fn_EczaciEczaneYetkisi (@KullaniciId INT, @EczaneId INT)
RETURNS BIT
AS
BEGIN
    IF @KullaniciId IS NULL OR @EczaneId IS NULL RETURN 0;
    IF ISNULL(dbo.fn_AktifRolKodu(@KullaniciId), '') <> 'ECZACI' RETURN 0;

    IF EXISTS (
        SELECT 1
        FROM dbo.EczaneCalisan c
        WHERE c.KullaniciId = @KullaniciId
          AND c.EczaneId = @EczaneId
          AND c.AktifMi = 1
    )
        RETURN 1;

    RETURN 0;
END;
GO

/* Doğrulama */
IF OBJECT_ID(N'dbo.fn_EczaciEczaneYetkisi', N'FN') IS NULL
    THROW 50099, N'DOĞRULAMA: dbo.fn_EczaciEczaneYetkisi fonksiyonu yok.', 1;
IF OBJECT_ID(N'dbo.EczaneCalisan', N'U') IS NULL
    THROW 50099, N'DOĞRULAMA: dbo.EczaneCalisan tablosu yok.', 1;
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = N'UX_EczaneCalisan_AktifKullanici'
      AND object_id = OBJECT_ID(N'dbo.EczaneCalisan')
      AND is_unique = 1 AND has_filter = 1
)
    THROW 50099, N'DOĞRULAMA: aktif eczacı için filtered unique index yok.', 1;
IF (SELECT COUNT(*) FROM dbo.Eczane WHERE Il = N'Manisa' AND IlacRadarRefId LIKE 'ECZ-45-%') < 6
    THROW 50099, N'DOĞRULAMA: Manisa için 6 eczane bulunmalı.', 1;
IF (SELECT COUNT(*)
    FROM dbo.Kullanici k
    JOIN dbo.Rol r ON r.RolId = k.RolId
    WHERE r.Kod = 'ECZACI' AND k.Eposta IN ('eczaci@eilac.local', 'eczaci2@eilac.local')) <> 2
    THROW 50099, N'DOĞRULAMA: ECZACI rolünde iki örnek kullanıcı bulunmalı.', 1;
IF (SELECT COUNT(*)
    FROM dbo.EczaneCalisan c
    JOIN dbo.Eczane e ON e.EczaneId = c.EczaneId
    WHERE e.IlacRadarRefId = 'ECZ-45-001' AND c.AktifMi = 1) < 2
    THROW 50099, N'DOĞRULAMA: ECZ-45-001 eczanesinde iki aktif eczacı bulunmalı.', 1;
IF EXISTS (
    SELECT KullaniciId FROM dbo.EczaneCalisan WHERE AktifMi = 1
    GROUP BY KullaniciId HAVING COUNT(*) > 1
)
    THROW 50099, N'DOĞRULAMA: bir eczacının birden fazla aktif eczanesi var.', 1;

DECLARE @Eczaci1 INT = (SELECT KullaniciId FROM dbo.Kullanici WHERE Eposta = 'eczaci@eilac.local');
DECLARE @Eczaci2 INT = (SELECT KullaniciId FROM dbo.Kullanici WHERE Eposta = 'eczaci2@eilac.local');
DECLARE @EczaneAktif INT = (SELECT EczaneId FROM dbo.Eczane WHERE IlacRadarRefId = 'ECZ-45-001');
DECLARE @EczaneEski INT = (SELECT EczaneId FROM dbo.Eczane WHERE IlacRadarRefId = 'ECZ-45-002');
DECLARE @EczaneDiger INT = (SELECT EczaneId FROM dbo.Eczane WHERE IlacRadarRefId = 'ECZ-45-003');
DECLARE @Admin INT = (
    SELECT TOP (1) k.KullaniciId
    FROM dbo.Kullanici k
    JOIN dbo.Rol r ON r.RolId = k.RolId
    WHERE r.Kod = 'ADMIN' AND k.AktifMi = 1
    ORDER BY k.KullaniciId
);

IF dbo.fn_EczaciEczaneYetkisi(@Eczaci1, @EczaneAktif) <> 1
    THROW 50099, N'DOĞRULAMA: eczacı aktif çalıştığı eczanede yetkili olmalı.', 1;
IF dbo.fn_EczaciEczaneYetkisi(@Eczaci2, @EczaneAktif) <> 1
    THROW 50099, N'DOĞRULAMA: aynı eczanedeki ikinci eczacı yetkili olmalı.', 1;
IF dbo.fn_EczaciEczaneYetkisi(@Eczaci1, @EczaneEski) <> 0
    THROW 50099, N'DOĞRULAMA: pasif eczane bağlantısı yetki vermemeli.', 1;
IF dbo.fn_EczaciEczaneYetkisi(@Eczaci1, @EczaneDiger) <> 0
    THROW 50099, N'DOĞRULAMA: eczacı çalışmadığı eczanede yetkili olmamalı.', 1;
IF @Admin IS NOT NULL AND dbo.fn_EczaciEczaneYetkisi(@Admin, @EczaneAktif) <> 0
    THROW 50099, N'DOĞRULAMA: ADMIN eczacı yetkisi almamalı.', 1;
IF dbo.fn_EczaciEczaneYetkisi(NULL, @EczaneAktif) <> 0
   OR dbo.fn_EczaciEczaneYetkisi(@Eczaci1, NULL) <> 0
    THROW 50099, N'DOĞRULAMA: boş kullanıcı veya eczane yetki vermemeli.', 1;

PRINT N'18_ilacradar_eczane.sql uygulandı: EczaneCalisan, ECZACI kullanıcıları, Manisa eczaneleri ve fn_EczaciEczaneYetkisi hazır.';
GO
