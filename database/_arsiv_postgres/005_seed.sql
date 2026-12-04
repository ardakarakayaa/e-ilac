-- Demo verisi. Tüm hesapların parolası: Test1234!
-- T.C. kimlik numaraları sentetiktir, gerçek kişiye ait değildir.
-- Prospektüs metinleri eğitim amaçlı özettir, tedavi kararı yerine geçmez.

SET TIME ZONE 'Europe/Istanbul';

INSERT INTO rol (kod, ad) VALUES
  ('hasta', 'Hasta'),
  ('yakin', 'Yakın'),
  ('doktor', 'Doktor'),
  ('eczaci', 'Eczacı'),
  ('yonetici', 'Yönetici');

INSERT INTO kullanici (ad, soyad, eposta, sifre_hash, rol_id, tc_kimlik, telefon, dogum_tarihi)
SELECT 'Ayşe', 'Demir', 'ayse@eilac.test', crypt('Test1234!', gen_salt('bf')), r.id,
  '10000000102', '05001110001', DATE '1952-04-12'
FROM rol r WHERE r.kod = 'hasta';

INSERT INTO kullanici (ad, soyad, eposta, sifre_hash, rol_id, tc_kimlik, telefon, dogum_tarihi)
SELECT 'Mehmet', 'Demir', 'mehmet@eilac.test', crypt('Test1234!', gen_salt('bf')), r.id,
  '10000000110', '05001110002', DATE '1984-09-03'
FROM rol r WHERE r.kod = 'yakin';

INSERT INTO kullanici (ad, soyad, eposta, sifre_hash, rol_id, tc_kimlik, telefon, dogum_tarihi)
SELECT 'Zeynep', 'Demir', 'zeynep@eilac.test', crypt('Test1234!', gen_salt('bf')), r.id,
  '10000000128', '05001110003', DATE '1991-01-20'
FROM rol r WHERE r.kod = 'hasta';

INSERT INTO kullanici (ad, soyad, eposta, sifre_hash, rol_id, tc_kimlik, telefon, dogum_tarihi)
SELECT 'Elif', 'Demir', 'elif@eilac.test', crypt('Test1234!', gen_salt('bf')), r.id,
  '10000000136', NULL, DATE '2024-06-01'
FROM rol r WHERE r.kod = 'hasta';

INSERT INTO kullanici (ad, soyad, eposta, sifre_hash, rol_id, tc_kimlik, telefon, dogum_tarihi)
SELECT 'Selin', 'Kaya', 'selin@eilac.test', crypt('Test1234!', gen_salt('bf')), r.id,
  '10000000144', '05001110005', DATE '1988-07-15'
FROM rol r WHERE r.kod = 'doktor';

INSERT INTO hasta_profil (kullanici_id, kan_grubu, kronik_not, cocuk)
SELECT id, 'A+', 'Tip 2 diyabet, hipertansiyon', false FROM kullanici WHERE eposta = 'ayse@eilac.test';

INSERT INTO hasta_profil (kullanici_id, kan_grubu, kronik_not, cocuk)
SELECT id, '0+', NULL, false FROM kullanici WHERE eposta = 'zeynep@eilac.test';

INSERT INTO hasta_profil (kullanici_id, kan_grubu, kronik_not, cocuk)
SELECT id, '0+', NULL, true FROM kullanici WHERE eposta = 'elif@eilac.test';

INSERT INTO yakinlik (hasta_id, yakin_id, iliski, icme_yetkisi)
SELECT h.id, y.id, 'oğul', true
FROM kullanici h, kullanici y
WHERE h.eposta = 'ayse@eilac.test' AND y.eposta = 'mehmet@eilac.test';

INSERT INTO yakinlik (hasta_id, yakin_id, iliski, icme_yetkisi)
SELECT h.id, y.id, 'ebeveyn', true
FROM kullanici h, kullanici y
WHERE h.eposta = 'elif@eilac.test' AND y.eposta = 'zeynep@eilac.test';

INSERT INTO doktor_hasta (doktor_id, hasta_id)
SELECT d.id, h.id
FROM kullanici d
JOIN kullanici h ON h.eposta IN ('ayse@eilac.test', 'zeynep@eilac.test', 'elif@eilac.test')
WHERE d.eposta = 'selin@eilac.test';

INSERT INTO ilac (barkod, ad, etken_madde, form, uretici) VALUES
  ('EILAC0000001', 'Metformin 1000 mg', 'metformin', 'tablet', 'Demo İlaç'),
  ('EILAC0000002', 'Amlodipin 5 mg', 'amlodipine', 'tablet', 'Demo İlaç');

INSERT INTO prospektus (
  ilac_id, endikasyon, ne_zaman, saat_onerisi, aclik_tokluk, yan_etki, uyarilar, kaynak
)
SELECT id,
  'Tip 2 diyabette kan şekeri kontrolüne yardımcı olur. Doktorun yazdığı süre boyunca kullanılır.',
  'Düzenli olarak, mümkünse her gün aynı saatlerde alınır. Bir doz kaçtıysa sonraki dozu çiftleme.',
  'Günde iki kez, sabah ve akşam öğünleriyle.',
  'Mide yakınmasını azaltmak için yemek sırasında veya hemen sonrasında alınır.',
  'Bulantı, ishal, karın ağrısı ve metalik tat görülebilir. Şiddetli nefes darlığında hekime başvurulur.',
  'Böbrek yetmezliği, ağır enfeksiyon ve alkol ile birlikte kullanım hekim kontrolü ister. Bu metin eğitim özetidir.',
  'e-ilaç demo özeti. OpenFDA etken madde kaydı ile desteklenir.'
FROM ilac WHERE barkod = 'EILAC0000001';

INSERT INTO prospektus (
  ilac_id, endikasyon, ne_zaman, saat_onerisi, aclik_tokluk, yan_etki, uyarilar, kaynak
)
SELECT id,
  'Yüksek tansiyon tedavisinde damarları gevşeterek basıncı düşürmeye yardımcı olur.',
  'Her gün aynı saatte, bir kez alınır. Unutulan doz hatırlandığında alınır, sonraki doza az süre kaldıysa atlanır.',
  'Günde bir kez, sabah.',
  'Aç veya tok alınabilir. Greyfurt suyu ile birlikte alınmaz.',
  'Ayak bileğinde şişlik, baş dönmesi, yüzde sıcaklık hissi görülebilir.',
  'Aniden kesilmez. Tansiyon çok düşerse veya baygınlık olursa hekime haber verilir. Bu metin eğitim özetidir.',
  'e-ilaç demo özeti. OpenFDA etken madde kaydı ile desteklenir.'
FROM ilac WHERE barkod = 'EILAC0000002';

INSERT INTO recete (hasta_id, doktor_id, recete_tarihi, raporlu, rapor_baslangic, rapor_bitis, notlar)
SELECT h.id, d.id, current_date, true, current_date, current_date + 180,
  'Raporlu metformin. Günde 2 doz.'
FROM kullanici h, kullanici d
WHERE h.eposta = 'ayse@eilac.test' AND d.eposta = 'selin@eilac.test';

INSERT INTO recete_kalem (recete_id, ilac_id, adet, gunluk_doz, baslangic, bitis, saatler, kullanim_notu)
SELECT r.id, i.id, 60, 2, current_date, current_date + 2,
  ARRAY['08:00', '20:00']::time[],
  'Öğünle birlikte'
FROM recete r
JOIN kullanici h ON h.id = r.hasta_id AND h.eposta = 'ayse@eilac.test'
JOIN ilac i ON i.barkod = 'EILAC0000001';

INSERT INTO recete (hasta_id, doktor_id, recete_tarihi, raporlu, notlar)
SELECT h.id, d.id, current_date, false, 'Amlodipin, günde bir doz.'
FROM kullanici h, kullanici d
WHERE h.eposta = 'ayse@eilac.test' AND d.eposta = 'selin@eilac.test';

INSERT INTO recete_kalem (recete_id, ilac_id, adet, gunluk_doz, baslangic, bitis, saatler, kullanim_notu)
SELECT r.id, i.id, 30, 1, current_date, current_date + 2,
  ARRAY['09:00']::time[],
  'Her gün aynı saatte'
FROM recete r
JOIN ilac i ON i.barkod = 'EILAC0000002'
JOIN kullanici h ON h.id = r.hasta_id AND h.eposta = 'ayse@eilac.test'
WHERE r.raporlu = false;

CALL sp_doz_plani_olustur(
  (SELECT k.id FROM recete_kalem k JOIN ilac i ON i.id = k.ilac_id WHERE i.barkod = 'EILAC0000001' LIMIT 1),
  NULL
);

CALL sp_doz_plani_olustur(
  (SELECT k.id FROM recete_kalem k JOIN ilac i ON i.id = k.ilac_id WHERE i.barkod = 'EILAC0000002' LIMIT 1),
  NULL
);

UPDATE doz_plani
SET planlanan_zaman = now() - interval '2 hours'
WHERE id = (
  SELECT d.id
  FROM doz_plani d
  JOIN recete_kalem k ON k.id = d.recete_kalem_id
  JOIN ilac i ON i.id = k.ilac_id
  WHERE i.barkod = 'EILAC0000001'
  ORDER BY d.sira
  LIMIT 1
);

INSERT INTO asi_tanim (kod, ad, doz_sirasi, ay_offset) VALUES
  ('HepB', 'Hepatit B', 1, 0),
  ('HepB', 'Hepatit B', 2, 1),
  ('HepB', 'Hepatit B', 3, 6),
  ('BCG', 'BCG', 1, 2),
  ('DABT', 'DaBT-İPA-Hib', 1, 2),
  ('DABT', 'DaBT-İPA-Hib', 2, 4),
  ('DABT', 'DaBT-İPA-Hib', 3, 6),
  ('DABT', 'DaBT-İPA-Hib', 4, 18),
  ('KPA', 'KPA', 1, 2),
  ('KPA', 'KPA', 2, 4),
  ('KPA', 'KPA', 3, 12),
  ('OPA', 'OPA', 1, 6),
  ('OPA', 'OPA', 2, 18),
  ('KKK', 'KKK', 1, 12),
  ('SUCI', 'Suçiçeği', 1, 12),
  ('HEPA', 'Hepatit A', 1, 18),
  ('HEPA', 'Hepatit A', 2, 24);

CALL sp_asi_plani_olustur(
  (SELECT id FROM kullanici WHERE eposta = 'elif@eilac.test'),
  NULL
);

UPDATE asi_kaydi k
SET durum = 'uygulandi',
    uygulanan_tarih = k.planlanan_tarih,
    uygulayan = 'Aile sağlığı merkezi'
FROM asi_tanim t
WHERE k.asi_tanim_id = t.id
  AND t.kod = 'HepB'
  AND t.doz_sirasi <= 2
  AND k.hasta_id = (SELECT id FROM kullanici WHERE eposta = 'elif@eilac.test');
