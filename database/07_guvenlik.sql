/* =====================================================================
   e-İlaç | 07 - Rol bazlı yetkilendirme (GRANT/DENY) ve Dynamic Data Masking
   Roller:
     rol_uygulama  : Gateway ve iş servisleri. Tablolarda CRUD (silme hariç), SP/UDF çalıştırma, UNMASK.
     rol_doktor    : Yalnız takip view'ları + maskeli hasta bilgisi; klinik not için kolon bazlı UNMASK.
     rol_raporlama : Yalnız dw şeması ve kimliksiz view'lar. Ham kimlik tablolarına DENY.
     rol_etl       : dw.sp_EtlCalistir çalıştırır.
   Demo kullanıcıları LOGIN'siz oluşturulur; EXECUTE AS USER ile denenebilir (09_dogrulama.sql).
   Gerçek bağlantı için 90_uygulama_login.sql (opsiyonel).
   ===================================================================== */
USE EIlacDB;
GO

/* ---------- Dynamic Data Masking ----------
   Maskeler 01_tablolar.sql içinde kolon tanımında verilir (MASKED WITH ...),
   çünkü indeks/UNIQUE bağımlılığı olan kolonlara sonradan ALTER ile maske eklenemez.
     Kullanici.Eposta    email()                 -> aXX@XXXX.com
     Kullanici.Telefon   partial(3,"*****",2)    -> 053*****33
     Kullanici.SifreHash default()               -> xxxx
     Hasta.TcKimlikNo    partial(3,"******",2)   -> 123******01
     Hasta.KronikNot     default()               -> xxxx
     Doktor.DiplomaNo    partial(2,"****",0)     -> DR****
   Maskesiz görmek için UNMASK yetkisi gerekir (aşağıda rol bazlı verilir). */
SELECT OBJECT_NAME(object_id) AS Tablo, name AS Kolon, masking_function AS Maske
FROM sys.masked_columns;
GO

/* ---------- Roller ---------- */
CREATE ROLE rol_uygulama;
CREATE ROLE rol_doktor;
CREATE ROLE rol_raporlama;
CREATE ROLE rol_etl;
GO

-- Uygulama: veri okur/yazar, iş kurallarını SP üzerinden yürütür.
GRANT SELECT, INSERT, UPDATE ON SCHEMA::dbo TO rol_uygulama;
GRANT EXECUTE ON SCHEMA::dbo TO rol_uygulama;
GRANT SELECT ON dw.vw_KpiPanosu TO rol_uygulama;
GRANT SELECT ON dw.vw_AylikKpi TO rol_uygulama;
GRANT UNMASK TO rol_uygulama;
DENY DELETE ON SCHEMA::dbo TO rol_uygulama;
-- Stok defteri ve servis denetim kaydı değiştirilemez (yalnız ekleme).
DENY UPDATE ON dbo.IlacStokHareket TO rol_uygulama;
DENY UPDATE ON dbo.ServisCagriLog  TO rol_uygulama;
DENY UPDATE ON dbo.DozKaydirmaLog  TO rol_uygulama;
GO

-- Doktor: takip ekranları; hasta tablosunu maskeli görür, klinik notu açık görür.
GRANT SELECT ON dbo.vw_HastaUyumOzeti      TO rol_doktor;
GRANT SELECT ON dbo.vw_RaporluIlacTakip    TO rol_doktor;
GRANT SELECT ON dbo.vw_KritikVitalUyarilari TO rol_doktor;
GRANT SELECT ON dbo.vw_AsiTakvimiDurum     TO rol_doktor;
GRANT SELECT ON dbo.vw_BugunkuDozlar       TO rol_doktor;
GRANT SELECT ON dbo.fn_HastaDozGecmisi     TO rol_doktor;
GRANT SELECT ON dbo.Hasta                  TO rol_doktor;
GRANT UNMASK ON dbo.Hasta(KronikNot)       TO rol_doktor;
DENY SELECT ON dbo.Kullanici               TO rol_doktor;
DENY INSERT, UPDATE, DELETE ON SCHEMA::dbo TO rol_doktor;
GO

-- Raporlama / analist: yalnız veri ambarı ve kimliksiz görünümler.
GRANT SELECT ON SCHEMA::dw TO rol_raporlama;
GRANT SELECT ON dbo.vw_HastaDemografi            TO rol_raporlama;
GRANT SELECT ON dbo.vw_KarsilanmayanTalepHaritasi TO rol_raporlama;
DENY SELECT ON dbo.Kullanici TO rol_raporlama;
DENY SELECT ON dbo.Hasta     TO rol_raporlama;
DENY EXECUTE ON SCHEMA::dbo  TO rol_raporlama;
GO

-- ETL işi: yalnız ETL yordamını çalıştırır (sahiplik zinciri ile tablolara erişir).
GRANT EXECUTE ON dw.sp_EtlCalistir TO rol_etl;
GO

/* ---------- Demo kullanıcıları (login'siz) ---------- */
CREATE USER usr_gateway      WITHOUT LOGIN;
CREATE USER usr_doktor_demo  WITHOUT LOGIN;
CREATE USER usr_analist_demo WITHOUT LOGIN;
CREATE USER usr_etl          WITHOUT LOGIN;

ALTER ROLE rol_uygulama  ADD MEMBER usr_gateway;
ALTER ROLE rol_doktor    ADD MEMBER usr_doktor_demo;
ALTER ROLE rol_raporlama ADD MEMBER usr_analist_demo;
ALTER ROLE rol_etl       ADD MEMBER usr_etl;
GO
