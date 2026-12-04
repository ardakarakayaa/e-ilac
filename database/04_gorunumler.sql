/* =====================================================================
   e-İlaç | 04 - Görünümler (View)
   Ön yüz ekranları ve doktor/raporlama rolleri tabloya değil bu view'lara bakar.
   ===================================================================== */
USE EIlacDB;
GO

/* 1) Bugünün doz listesi (hatırlatıcı ekranı) */
CREATE OR ALTER VIEW dbo.vw_BugunkuDozlar
AS
SELECT d.DozId, r.HastaId, h.Ad + N' ' + h.Soyad AS HastaAdSoyad,
       i.IlacId, i.Ad AS IlacAd, k.DozMiktari, p.AclikTokluk,
       d.OrijinalZaman, d.PlanlananZaman, d.GerceklesenZaman, d.Durum,
       d.KaydirmaDakika, d.UyariSayisi,
       CASE WHEN d.Durum = 'BEKLIYOR' AND d.PlanlananZaman < SYSDATETIME()
            THEN DATEDIFF(MINUTE, d.PlanlananZaman, SYSDATETIME()) ELSE 0 END AS GecikmeDakika
FROM dbo.DozPlani d
JOIN dbo.ReceteKalem k ON k.ReceteKalemId = d.ReceteKalemId
JOIN dbo.Recete r      ON r.ReceteId = k.ReceteId
JOIN dbo.Hasta h       ON h.HastaId = r.HastaId
JOIN dbo.Ilac i        ON i.IlacId = k.IlacId
LEFT JOIN dbo.Prospektus p ON p.IlacId = i.IlacId
WHERE d.PlanlananZaman >= CAST(CAST(SYSDATETIME() AS DATE) AS DATETIME2(0))
  AND d.PlanlananZaman <  DATEADD(DAY, 1, CAST(CAST(SYSDATETIME() AS DATE) AS DATETIME2(0)))
  AND d.Durum <> 'IPTAL';
GO

/* 2) Hasta bazında son 30 gün tedavi uyum özeti */
CREATE OR ALTER VIEW dbo.vw_HastaUyumOzeti
AS
SELECT h.HastaId, h.Ad + N' ' + h.Soyad AS HastaAdSoyad,
       COUNT(d.DozId) AS PlanlananDoz,
       SUM(CASE WHEN d.Durum = 'ALINDI'     THEN 1 ELSE 0 END) AS ZamanindaAlinan,
       SUM(CASE WHEN d.Durum = 'GEC_ALINDI' THEN 1 ELSE 0 END) AS GecAlinan,
       SUM(CASE WHEN d.Durum = 'KACIRILDI'  THEN 1 ELSE 0 END) AS Kacirilan,
       dbo.fn_TedaviUyumOrani(h.HastaId, DATEADD(DAY, -30, CAST(SYSDATETIME() AS DATE)), CAST(SYSDATETIME() AS DATE)) AS UyumYuzdesi
FROM dbo.Hasta h
LEFT JOIN dbo.Recete r      ON r.HastaId = h.HastaId
LEFT JOIN dbo.ReceteKalem k ON k.ReceteId = r.ReceteId
LEFT JOIN dbo.DozPlani d    ON d.ReceteKalemId = k.ReceteKalemId
                           AND d.OrijinalZaman <= SYSDATETIME()
                           AND d.OrijinalZaman >= DATEADD(DAY, -30, SYSDATETIME())
                           AND d.Durum <> 'IPTAL'
GROUP BY h.HastaId, h.Ad, h.Soyad;
GO

/* 3) Raporlu ilaç ve doktor kontrol takibi */
CREATE OR ALTER VIEW dbo.vw_RaporluIlacTakip
AS
SELECT r.ReceteId, r.HastaId, h.Ad + N' ' + h.Soyad AS HastaAdSoyad,
       dr.Ad + N' ' + dr.Soyad AS DoktorAdSoyad, dr.Brans,
       i.Ad AS IlacAd, k.ToplamAdet, k.KalanAdet, k.GunlukDozSayisi, k.DozMiktari,
       r.RaporBaslangic, r.RaporBitis, r.KontrolTarihi,
       DATEDIFF(DAY, CAST(SYSDATETIME() AS DATE), r.RaporBitis) AS RaporKalanGun,
       CAST(FLOOR(k.KalanAdet / NULLIF(k.GunlukDozSayisi * k.DozMiktari, 0)) AS INT) AS IlacYeterlilikGun,
       CASE WHEN r.RaporBitis < CAST(SYSDATETIME() AS DATE) THEN 'RAPOR_BITTI'
            WHEN DATEDIFF(DAY, CAST(SYSDATETIME() AS DATE), r.RaporBitis) <= 15 THEN 'YENILEME_YAKLASIYOR'
            ELSE 'GECERLI' END AS RaporDurumu
FROM dbo.Recete r
JOIN dbo.Hasta h        ON h.HastaId = r.HastaId
JOIN dbo.ReceteKalem k  ON k.ReceteId = r.ReceteId
JOIN dbo.Ilac i         ON i.IlacId = k.IlacId
LEFT JOIN dbo.Doktor dr ON dr.DoktorId = r.DoktorId
WHERE r.RaporluMu = 1;
GO

/* 4) Çocuk aşı takvimi: yapıldı / yaklaşıyor / gecikti */
CREATE OR ALTER VIEW dbo.vw_AsiTakvimiDurum
AS
SELECT a.AsiKaydiId, a.HastaId, h.Ad + N' ' + h.Soyad AS CocukAdSoyad,
       dbo.fn_YasHesapla(h.DogumTarihi, CAST(SYSDATETIME() AS DATE)) AS Yas,
       t.Kod AS AsiKod, t.Ad AS AsiAd, t.DozSirasi, a.PlanlananTarih, a.UygulananTarih,
       CASE WHEN a.Durum = 'UYGULANDI' THEN 'YAPILDI'
            WHEN a.Durum = 'ATLANDI'   THEN 'ATLANDI'
            WHEN a.PlanlananTarih < CAST(SYSDATETIME() AS DATE) THEN 'GECIKTI'
            WHEN a.PlanlananTarih <= DATEADD(DAY, 14, CAST(SYSDATETIME() AS DATE)) THEN 'YAKLASIYOR'
            ELSE 'PLANLANDI' END AS TakipDurumu
FROM dbo.AsiKaydi a
JOIN dbo.AsiTanim t ON t.AsiTanimId = a.AsiTanimId
JOIN dbo.Hasta h    ON h.HastaId = a.HastaId;
GO

/* 5) Kritik vital uyarıları (son 7 gün) */
CREATE OR ALTER VIEW dbo.vw_KritikVitalUyarilari
AS
SELECT o.OlcumId, o.HastaId, h.Ad + N' ' + h.Soyad AS HastaAdSoyad,
       t.Kod AS VitalKod, t.Ad AS VitalAd, o.Deger, t.Birim, t.KritikAlt, t.KritikUst,
       dbo.fn_VitalDurum(o.VitalTurId, o.Deger) AS Durum, o.OlcumZamani
FROM dbo.VitalOlcum o
JOIN dbo.VitalTur t ON t.VitalTurId = o.VitalTurId
JOIN dbo.Hasta h    ON h.HastaId = o.HastaId
WHERE (o.Deger < t.KritikAlt OR o.Deger > t.KritikUst)
  AND o.OlcumZamani >= DATEADD(DAY, -7, SYSDATETIME());
GO

/* 6) Karşılanmayan ilaç talebi haritası (il / ilçe / ilaç) */
CREATE OR ALTER VIEW dbo.vw_KarsilanmayanTalepHaritasi
AS
SELECT t.Il, t.Ilce, i.IlacId, i.Ad AS IlacAd, e.Ad AS EtkenMadde,
       COUNT(*) AS TalepSayisi,
       SUM(CASE WHEN t.Durum = 'KARSILANAMADI' THEN 1 ELSE 0 END) AS KarsilanmayanSayisi,
       MAX(t.TalepZamani) AS SonTalepZamani
FROM dbo.IlacTalep t
JOIN dbo.Ilac i       ON i.IlacId = t.IlacId
JOIN dbo.EtkenMadde e ON e.EtkenMaddeId = i.EtkenMaddeId
GROUP BY t.Il, t.Ilce, i.IlacId, i.Ad, e.Ad;
GO

/* 7) Düşük stok uyarıları (hastanın elindeki ilaç) */
CREATE OR ALTER VIEW dbo.vw_DusukStokUyarilari
AS
SELECT k.ReceteKalemId, r.HastaId, h.Ad + N' ' + h.Soyad AS HastaAdSoyad,
       i.IlacId, i.Barkod, i.Ad AS IlacAd, k.KalanAdet, k.KritikStokAdet,
       CAST(FLOOR(k.KalanAdet / NULLIF(k.GunlukDozSayisi * k.DozMiktari, 0)) AS INT) AS YeterlilikGun
FROM dbo.ReceteKalem k
JOIN dbo.Recete r ON r.ReceteId = k.ReceteId
JOIN dbo.Hasta h  ON h.HastaId = r.HastaId
JOIN dbo.Ilac i   ON i.IlacId = k.IlacId
WHERE k.AktifMi = 1 AND k.KalanAdet <= k.KritikStokAdet;
GO

/* 8) Kimlik bilgisi içermeyen hasta demografisi (raporlama rolü için) */
CREATE OR ALTER VIEW dbo.vw_HastaDemografi
AS
SELECT h.HastaId,
       dbo.fn_YasHesapla(h.DogumTarihi, CAST(SYSDATETIME() AS DATE)) AS Yas,
       CASE WHEN dbo.fn_YasHesapla(h.DogumTarihi, CAST(SYSDATETIME() AS DATE)) < 18 THEN 'COCUK'
            WHEN dbo.fn_YasHesapla(h.DogumTarihi, CAST(SYSDATETIME() AS DATE)) < 65 THEN 'YETISKIN'
            ELSE 'YASLI' END AS YasGrubu,
       h.Cinsiyet, h.KanGrubu, h.OnayModu
FROM dbo.Hasta h;
GO
