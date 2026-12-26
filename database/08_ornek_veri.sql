/* =====================================================================
   e-İlaç | 08 - Örnek (demo) veri
   Demo parola (tüm kullanıcılar): Demo123!  (bcrypt hash)
   Son 14 günün doz geçmişi simüle edilir, ardından ETL çalıştırılır.
   ===================================================================== */
USE EIlacDB;
GO
SET NOCOUNT ON;

DECLARE @Hash VARCHAR(200) = '$2b$10$6ORlzoZi0RWpmrGfGlIpKuPE9ngFx0qXPF/K/Zv6w0pggWDPzggr6';
DECLARE @Bugun DATE = CAST(SYSDATETIME() AS DATE);

INSERT INTO dbo.Rol (RolId, Kod, Ad) VALUES
 (1, 'ADMIN', N'Yönetici'), (2, 'HASTA', N'Hasta'), (3, 'YAKIN', N'Hasta Yakını'),
 (4, 'DOKTOR', N'Doktor'), (5, 'ECZACI', N'Eczacı');

INSERT INTO dbo.Kullanici (RolId, Ad, Soyad, Eposta, Telefon, SifreHash) VALUES
 (1, N'Arda',   N'Karakaya', 'admin@eilac.local',  '05000000000', @Hash),  -- 1
 (2, N'Ayşe',   N'Yılmaz',   'ayse@eilac.local',   '05321112233', @Hash),  -- 2
 (3, N'Mehmet', N'Yılmaz',   'mehmet@eilac.local', '05334445566', @Hash),  -- 3
 (4, N'Can',    N'Öztürk',   'dr.can@eilac.local', '05357778899', @Hash),  -- 4
 (2, N'Elif',   N'Demir',    'elif@eilac.local',   '05441234567', @Hash);  -- 5

INSERT INTO dbo.Hasta (KullaniciId, Ad, Soyad, TcKimlikNo, DogumTarihi, Cinsiyet, KanGrubu, KronikNot, OnayModu) VALUES
 (2,    N'Ayşe',   N'Yılmaz', '12345678901', '1952-04-12', 'K', 'A+', N'Tip 2 diyabet, hipertansiyon', 'ORTAK'),
 (5,    N'Elif',   N'Demir',  '23456789012', '1994-09-30', 'K', '0+', NULL, 'HASTA'),
 (NULL, N'Deniz',  N'Demir',  NULL, DATEADD(MONTH, -14, @Bugun), 'E', NULL, NULL, 'YAKIN'),
 (3,    N'Mehmet', N'Yılmaz', NULL, '1978-03-20', 'E', NULL, NULL, 'HASTA');

INSERT INTO dbo.HastaYakin (HastaId, YakinKullaniciId, Iliski, OnayYetkisiVarMi, BildirimAlirMi) VALUES
 (1, 3, 'COCUK', 1, 1),     -- Mehmet, annesi Ayşe'nin dozunu onaylayabilir
 (3, 5, 'EBEVEYN', 1, 1);   -- Elif, oğlu Deniz'in velisi

INSERT INTO dbo.Doktor (KullaniciId, Ad, Soyad, Brans, Kurum, DiplomaNo) VALUES
 (4, N'Can', N'Öztürk', N'İç Hastalıkları', N'Kadıköy Devlet Hastanesi', 'DR-34-10234');

INSERT INTO dbo.EtkenMadde (Ad, AtcKodu) VALUES
 (N'Metformin', 'A10BA02'), (N'Ramipril', 'C09AA05'), (N'Parasetamol', 'N02BE01'), (N'Amoksisilin', 'J01CA04');

INSERT INTO dbo.Ilac (Barkod, Ad, EtkenMaddeId, Form, Doz, Uretici, ReceteTuru) VALUES
 ('8699569090717', N'Glifor 1000 mg',      1, 'TABLET', N'1000 mg', N'Bilim İlaç', 'NORMAL'),
 ('8699525095015', N'Glukofen 1000 mg',    1, 'TABLET', N'1000 mg', N'Merck',      'NORMAL'),
 ('8699540090019', N'Delix 5 mg',          2, 'TABLET', N'5 mg',    N'Sanofi',     'NORMAL'),
 ('8699514010103', N'Parol 500 mg',        3, 'TABLET', N'500 mg',  N'Atabay',     'RECETESIZ'),
 ('8699522520015', N'Calpol 120 mg/5 ml',  3, 'SURUP',  N'120 mg/5 ml', N'GSK',    'RECETESIZ'),
 ('8699525010018', N'Largopen 250 mg/5 ml',4, 'SURUP',  N'250 mg/5 ml', N'Bilim İlaç', 'NORMAL');

INSERT INTO dbo.Prospektus (IlacId, Endikasyon, KullanimSekli, AclikTokluk, YanEtkiler, Uyarilar) VALUES
 (1, N'Tip 2 diyabette kan şekerinin kontrolü.', N'Günde 2 kez, sabah ve akşam yemekle birlikte.', 'TOK', N'Bulantı, ishal, metalik tat.', N'Böbrek yetmezliğinde kullanılmaz.'),
 (3, N'Yüksek tansiyon ve kalp yetmezliği.',     N'Günde 1 kez, her gün aynı saatte.',            'FARKETMEZ', N'Kuru öksürük, baş dönmesi.', N'Hamilelikte kullanılmaz.'),
 (4, N'Ağrı ve ateş.',                           N'4-6 saat arayla, günde en fazla 4 kez.',       'FARKETMEZ', N'Nadiren alerjik reaksiyon.', N'Karaciğer hastalığında doz aşılmamalı.');

/* Ayşe: raporlu kronik reçete (14 gün önce başladı, 76 gün daha sürüyor) */
INSERT INTO dbo.Recete (HastaId, DoktorId, ReceteNo, ReceteTarihi, RaporluMu, RaporBaslangic, RaporBitis, KontrolTarihi, Notlar)
VALUES (1, 1, 'RX-2026-0001', DATEADD(DAY, -14, @Bugun), 1, DATEADD(DAY, -14, @Bugun), DATEADD(DAY, 10, @Bugun), DATEADD(DAY, 7, @Bugun), N'3 ayda bir HbA1c kontrolü');

INSERT INTO dbo.ReceteKalem (ReceteId, IlacId, DozMiktari, GunlukDozSayisi, MinDozAraligiDk, BaslangicTarihi, BitisTarihi, ToplamAdet, KalanAdet, KritikStokAdet) VALUES
 (1, 1, 1, 2, 480, DATEADD(DAY, -14, @Bugun), DATEADD(DAY, 10, @Bugun), 60, 60, 10),
 (1, 3, 1, 1, 720, DATEADD(DAY, -14, @Bugun), DATEADD(DAY, 10, @Bugun), 28, 28, 5);

INSERT INTO dbo.ReceteKalemSaat (ReceteKalemId, Sira, Saat) VALUES
 (1, 1, '08:00'), (1, 2, '20:00'), (2, 1, '09:00');

/* Deniz: kısa süreli antibiyotik */
INSERT INTO dbo.Recete (HastaId, DoktorId, ReceteTarihi) VALUES (3, 1, DATEADD(DAY, -2, @Bugun));
INSERT INTO dbo.ReceteKalem (ReceteId, IlacId, DozMiktari, GunlukDozSayisi, MinDozAraligiDk, BaslangicTarihi, BitisTarihi, ToplamAdet, KalanAdet, KritikStokAdet)
VALUES (2, 6, 5, 3, 360, DATEADD(DAY, -2, @Bugun), DATEADD(DAY, 5, @Bugun), 100, 100, 15);
INSERT INTO dbo.ReceteKalemSaat (ReceteKalemId, Sira, Saat) VALUES (3, 1, '08:00'), (3, 2, '14:00'), (3, 3, '20:00');
GO

DECLARE @n INT;
EXEC dbo.sp_DozPlaniOlustur @ReceteKalemId = 1, @EklenenSayisi = @n OUTPUT;
EXEC dbo.sp_DozPlaniOlustur @ReceteKalemId = 2, @EklenenSayisi = @n OUTPUT;
EXEC dbo.sp_DozPlaniOlustur @ReceteKalemId = 3, @EklenenSayisi = @n OUTPUT;
GO

/* Geçmiş doz simülasyonu: ~%75 zamanında, ~%15 geç, ~%10 kaçırıldı (dün ve öncesi) */
UPDATE d SET
    Durum = CASE WHEN d.DozId % 10 = 0 THEN 'KACIRILDI' WHEN d.DozId % 7 = 0 THEN 'GEC_ALINDI' ELSE 'ALINDI' END,
    GerceklesenZaman = CASE WHEN d.DozId % 10 = 0 THEN NULL
                            WHEN d.DozId % 7 = 0 THEN DATEADD(MINUTE, 55 + d.DozId % 40, d.OrijinalZaman)
                            ELSE DATEADD(MINUTE, d.DozId % 20, d.OrijinalZaman) END,
    UyariSayisi = CASE WHEN d.DozId % 10 = 0 THEN 3 WHEN d.DozId % 7 = 0 THEN 1 ELSE 0 END,
    IsaretleyenKullaniciId = CASE WHEN d.DozId % 10 = 0 THEN NULL WHEN r.HastaId = 1 THEN 2 ELSE 5 END
FROM dbo.DozPlani d
JOIN dbo.ReceteKalem k ON k.ReceteKalemId = d.ReceteKalemId
JOIN dbo.Recete r      ON r.ReceteId = k.ReceteId
WHERE d.OrijinalZaman < CAST(CAST(SYSDATETIME() AS DATE) AS DATETIME2(0));

/* Geçmiş tüketimi stok defterine işle ve kalan adedi güncelle */
INSERT INTO dbo.IlacStokHareket (ReceteKalemId, HareketTipi, Miktar, OncekiStok, SonrakiStok, DozId, HareketZamani)
SELECT d.ReceteKalemId, 'TUKETIM', -k.DozMiktari,
       k.ToplamAdet - k.DozMiktari * (ROW_NUMBER() OVER (PARTITION BY d.ReceteKalemId ORDER BY d.OrijinalZaman) - 1),
       k.ToplamAdet - k.DozMiktari * ROW_NUMBER() OVER (PARTITION BY d.ReceteKalemId ORDER BY d.OrijinalZaman),
       d.DozId, d.GerceklesenZaman
FROM dbo.DozPlani d
JOIN dbo.ReceteKalem k ON k.ReceteKalemId = d.ReceteKalemId
WHERE d.Durum IN ('ALINDI','GEC_ALINDI');

UPDATE k SET KalanAdet = k.ToplamAdet - ISNULL(x.Tuketilen, 0)
FROM dbo.ReceteKalem k
OUTER APPLY (SELECT SUM(-h.Miktar) AS Tuketilen FROM dbo.IlacStokHareket h WHERE h.ReceteKalemId = k.ReceteKalemId) x;
GO

/* Çocuk aşı takvimi: Ulusal Çocukluk Dönemi Aşılama Takvimi 2026 (1 Eylül 2026 itibarıyla güncel).
   Doz etiketi (EK DOZ / I / II / III / RAPEL) ve aktiflik 16_yakin_asi_ilac_tanima.sql'de eklenir. */
INSERT INTO dbo.AsiTanim (Kod, Ad, DozSirasi, OnerilenAy) VALUES
 ('HEPB', N'Hepatit B', 1, 0),
 ('BCG', N'BCG (Verem)', 1, 2),
 ('KPA', N'Konjuge Pnömokok', 1, 2), ('KPA', N'Konjuge Pnömokok', 2, 4), ('KPA', N'Konjuge Pnömokok', 3, 12),
 ('DABT-IPA-HIB-HEPB', N'6''lı Karma (DaBT-İPA-Hib-HepB)', 1, 2), ('DABT-IPA-HIB-HEPB', N'6''lı Karma (DaBT-İPA-Hib-HepB)', 2, 4),
 ('DABT-IPA-HIB-HEPB', N'6''lı Karma (DaBT-İPA-Hib-HepB)', 3, 6), ('DABT-IPA-HIB-HEPB', N'6''lı Karma (DaBT-İPA-Hib-HepB)', 4, 18),
 ('OPA', N'Oral Polio', 1, 6), ('OPA', N'Oral Polio', 2, 18),
 ('VAR', N'Suçiçeği', 1, 12), ('VAR', N'Suçiçeği', 2, 48),
 ('KKK', N'Kızamık-Kızamıkçık-Kabakulak', 1, 9), ('KKK', N'Kızamık-Kızamıkçık-Kabakulak', 2, 12), ('KKK', N'Kızamık-Kızamıkçık-Kabakulak', 3, 48),
 ('HEPA', N'Hepatit A', 1, 18), ('HEPA', N'Hepatit A', 2, 24),
 ('DABT-IPA', N'4''lü Karma (DaBT-İPA)', 1, 48),
 ('TD', N'Erişkin Tetanoz-Difteri (Td)', 1, 156);

DECLARE @n INT;
EXEC dbo.sp_AsiTakvimiOlustur @HastaId = 3, @EklenenSayisi = @n OUTPUT;

-- 12. aya kadar olanlar yapılmış; 12. ay aşılarından biri gecikmiş durumda kalsın.
UPDATE dbo.AsiKaydi
SET Durum = 'UYGULANDI', UygulananTarih = DATEADD(DAY, 3, PlanlananTarih), UygulayanKurum = N'Kadıköy ASM'
WHERE HastaId = 3 AND PlanlananTarih <= CAST(SYSDATETIME() AS DATE)
  AND AsiTanimId NOT IN (SELECT AsiTanimId FROM dbo.AsiTanim WHERE Kod = 'VAR');
GO

/* Vital ölçümler (son 14 gün) */
INSERT INTO dbo.VitalTur (VitalTurId, Kod, Ad, Birim, KritikAlt, KritikUst) VALUES
 (1, 'NABIZ',      N'Nabız',          N'atım/dk', 50, 120),
 (2, 'KAN_SEKERI', N'Kan Şekeri',     N'mg/dL',   70, 180),
 (3, 'SISTOLIK',   N'Büyük Tansiyon', N'mmHg',    90, 140),
 (4, 'DIASTOLIK',  N'Küçük Tansiyon', N'mmHg',    60, 90),
 (5, 'ATES',       N'Vücut Isısı',    N'°C',      35.5, 38),
 (6, 'SPO2',       N'Oksijen Satürasyonu', N'%',  92, 100);

;WITH G AS (SELECT TOP (14) ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) - 1 AS n FROM sys.all_objects)
INSERT INTO dbo.VitalOlcum (HastaId, VitalTurId, Deger, OlcumZamani, Kaynak)
SELECT 1, v.VitalTurId,
       CASE v.VitalTurId WHEN 1 THEN 72 + (G.n * 7) % 15
                         WHEN 2 THEN CASE WHEN G.n IN (3, 9) THEN 215 ELSE 115 + (G.n * 11) % 40 END
                         WHEN 3 THEN CASE WHEN G.n = 5 THEN 158 ELSE 122 + (G.n * 5) % 14 END END,
       DATEADD(HOUR, 8, CAST(DATEADD(DAY, -G.n, CAST(SYSDATETIME() AS DATE)) AS DATETIME2(0))), 'CIHAZ'
FROM G CROSS JOIN (VALUES (1), (2), (3)) v(VitalTurId);

INSERT INTO dbo.VitalOlcum (HastaId, VitalTurId, Deger, OlcumZamani) VALUES
 (3, 5, 38.6, DATEADD(HOUR, -30, SYSDATETIME())), (3, 5, 37.4, DATEADD(HOUR, -6, SYSDATETIME()));
GO

/* İlaçRadar: eczaneler, ayırtma, alım ve karşılanmayan talepler */
INSERT INTO dbo.Eczane (IlacRadarRefId, Ad, Il, Ilce, Enlem, Boylam, Telefon, NobetciMi, GuvenSkoru) VALUES
 ('ECZ-34-001', N'Moda Eczanesi',      N'İstanbul', N'Kadıköy',   40.986900, 29.025600, '02163300000', 1, 4.80),
 ('ECZ-06-001', N'Kızılay Eczanesi',   N'Ankara',   N'Çankaya',   39.920800, 32.854100, '03124200000', 0, 4.50),
 ('ECZ-35-001', N'Karşıyaka Eczanesi', N'İzmir',    N'Karşıyaka', 38.455700, 27.110900, '02323600000', 0, NULL);

INSERT INTO dbo.StokHaberVer (KullaniciId, IlacId, Il, Ilce) VALUES (2, 6, N'İstanbul', N'Kadıköy');

INSERT INTO dbo.IlacAyirtma (AyirtmaKodu, HastaId, IlacId, EczaneId, ReceteKalemId, Adet, BaslangicZamani, BitisZamani, Durum)
VALUES ('AYR-0001', 1, 1, 1, 1, 30, DATEADD(MINUTE, -40, SYSDATETIME()), DATEADD(MINUTE, 20, SYSDATETIME()), 'ONAYLANDI');

DECLARE @Stok DECIMAL(7,2);
EXEC dbo.sp_IlacStokHareketKaydet @ReceteKalemId = 1, @HareketTipi = 'ALIM', @Miktar = 30,
     @EczaneId = 1, @AyirtmaId = 1, @YeniStok = @Stok OUTPUT;

;WITH G AS (SELECT TOP (24) ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) AS n FROM sys.all_objects)
INSERT INTO dbo.IlacTalep (IlacId, HastaId, Il, Ilce, TalepZamani, Durum)
SELECT CASE WHEN n % 3 = 0 THEN 6 WHEN n % 3 = 1 THEN 1 ELSE 3 END,
       CASE WHEN n % 4 = 0 THEN 1 ELSE NULL END,
       CASE n % 3 WHEN 0 THEN N'İstanbul' WHEN 1 THEN N'Ankara' ELSE N'İzmir' END,
       CASE n % 3 WHEN 0 THEN N'Kadıköy'  WHEN 1 THEN N'Çankaya' ELSE N'Karşıyaka' END,
       DATEADD(HOUR, -n * 11, SYSDATETIME()),
       CASE WHEN n % 5 IN (0, 1) THEN 'KARSILANAMADI' ELSE 'KARSILANDI' END
FROM G;

INSERT INTO dbo.AsistanMesaj (KullaniciId, IlacId, Soru, Cevap) VALUES
 (2, 1, N'Glifor aç mı tok mu içilir?', N'Glifor yemekle birlikte (tok karnına), sabah ve akşam alınmalıdır.');
GO

EXEC dw.sp_EtlCalistir;
GO
PRINT N'Örnek veri yüklendi ve ETL çalıştırıldı.';
GO
