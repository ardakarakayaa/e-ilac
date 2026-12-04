CREATE VIEW v_bugunku_dozlar AS
SELECT
  d.id AS doz_id,
  r.hasta_id,
  k.id AS kalem_id,
  i.id AS ilac_id,
  i.ad AS ilac_ad,
  i.barkod,
  d.planlanan_zaman,
  d.gerceklesen_zaman,
  d.durum,
  d.uyari_sayisi,
  d.kaydirma_dakika,
  to_char(d.planlanan_zaman AT TIME ZONE 'Europe/Istanbul', 'HH24:MI') AS saat,
  k.kullanim_notu,
  r.raporlu
FROM doz_plani d
JOIN recete_kalem k ON k.id = d.recete_kalem_id
JOIN recete r ON r.id = k.recete_id
JOIN ilac i ON i.id = k.ilac_id
WHERE (d.planlanan_zaman AT TIME ZONE 'Europe/Istanbul')::date
    = (now() AT TIME ZONE 'Europe/Istanbul')::date;

CREATE VIEW v_uyum_ozeti AS
SELECT
  h.id AS hasta_id,
  h.ad,
  h.soyad,
  fn_uyum_yuzdesi(h.id) AS uyum_yuzdesi
FROM kullanici h
JOIN rol ro ON ro.id = h.rol_id
WHERE ro.ad = 'hasta';

CREATE VIEW v_doktor_paneli AS
SELECT
  dh.doktor_id,
  h.id AS hasta_id,
  h.ad || ' ' || h.soyad AS hasta_ad,
  fn_uyum_yuzdesi(h.id) AS uyum_yuzdesi,
  (
    SELECT COUNT(*)
    FROM doz_plani d
    JOIN recete_kalem k ON k.id = d.recete_kalem_id
    JOIN recete r ON r.id = k.recete_id
    WHERE r.hasta_id = h.id
      AND d.durum = 'kacirildi'
      AND d.planlanan_zaman > now() - interval '7 days'
  ) AS kacirilan_7gun,
  (
    SELECT MAX(d.gerceklesen_zaman)
    FROM doz_plani d
    JOIN recete_kalem k ON k.id = d.recete_kalem_id
    JOIN recete r ON r.id = k.recete_id
    WHERE r.hasta_id = h.id
  ) AS son_alim
FROM doktor_hasta dh
JOIN kullanici h ON h.id = dh.hasta_id
WHERE dh.aktif;

CREATE VIEW v_yakin_yetkileri AS
SELECT
  y.id,
  y.hasta_id,
  y.yakin_id,
  h.ad || ' ' || h.soyad AS hasta,
  yk.ad || ' ' || yk.soyad AS yakin,
  yk.eposta AS yakin_eposta,
  y.iliski,
  y.icme_yetkisi
FROM yakinlik y
JOIN kullanici h ON h.id = y.hasta_id
JOIN kullanici yk ON yk.id = y.yakin_id;

CREATE VIEW v_asi_takip AS
SELECT
  k.id AS kayit_id,
  k.hasta_id,
  t.kod,
  t.ad AS asi_ad,
  t.doz_sirasi,
  t.zorunlu,
  k.planlanan_tarih,
  k.uygulanan_tarih,
  CASE
    WHEN k.durum = 'uygulandi' THEN 'uygulandi'
    WHEN k.durum = 'atlandi' THEN 'atlandi'
    WHEN k.planlanan_tarih < current_date THEN 'gecikti'
    WHEN k.planlanan_tarih <= current_date + 30 THEN 'yaklasiyor'
    ELSE 'planlandi'
  END AS gorunen_durum
FROM asi_kaydi k
JOIN asi_tanim t ON t.id = k.asi_tanim_id;

CREATE VIEW v_kullanici_maskeli AS
SELECT
  k.id,
  k.ad,
  k.soyad,
  r.ad AS rol,
  fn_tc_maskele(k.tc_kimlik) AS tc_maskeli,
  CASE
    WHEN k.telefon IS NULL OR length(k.telefon) < 4 THEN NULL
    ELSE '***' || right(k.telefon, 4)
  END AS telefon_maskeli,
  regexp_replace(k.eposta, '(^.).*(@.*$)', '\1***\2') AS eposta_maskeli
FROM kullanici k
JOIN rol r ON r.id = k.rol_id;

CREATE VIEW v_recete_durumu AS
SELECT
  r.id AS recete_id,
  r.hasta_id,
  r.doktor_id,
  r.recete_tarihi,
  r.raporlu,
  r.rapor_baslangic,
  r.rapor_bitis,
  i.id AS ilac_id,
  i.ad AS ilac_ad,
  i.barkod,
  k.id AS kalem_id,
  k.adet,
  k.gunluk_doz,
  k.baslangic,
  k.bitis,
  k.saatler,
  k.kullanim_notu,
  (
    SELECT COUNT(*)
    FROM doz_plani d
    WHERE d.recete_kalem_id = k.id
      AND d.durum IN ('alindi', 'gec')
  ) AS alinan_doz,
  GREATEST(
    k.adet - (
      SELECT COUNT(*)
      FROM doz_plani d
      WHERE d.recete_kalem_id = k.id
        AND d.durum IN ('alindi', 'gec')
    ),
    0
  ) AS kalan_adet
FROM recete r
JOIN recete_kalem k ON k.recete_id = r.id
JOIN ilac i ON i.id = k.ilac_id;
