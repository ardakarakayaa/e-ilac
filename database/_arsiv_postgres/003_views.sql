-- En az 5 view. Rapor rolü ham T.C. ve parola görmez. Maskeleme view üzerinden yapılır.

CREATE OR REPLACE VIEW v_kullanici_maskeli AS
SELECT
  k.id,
  k.ad,
  k.soyad,
  k.eposta,
  fn_tc_maskele(k.tc_kimlik) AS tc_maskeli,
  k.telefon,
  k.dogum_tarihi,
  r.kod AS rol_kod,
  k.aktif
FROM kullanici k
JOIN rol r ON r.id = k.rol_id;

CREATE OR REPLACE VIEW v_bugunku_dozlar AS
SELECT
  d.id AS doz_id,
  rct.hasta_id,
  h.ad || ' ' || h.soyad AS hasta_ad,
  i.id AS ilac_id,
  i.ad AS ilac_ad,
  i.barkod,
  i.etken_madde,
  d.planlanan_zaman,
  d.gerceklesen_zaman,
  d.durum,
  d.uyari_sayisi,
  d.kaydirma_dakika,
  k.gunluk_doz,
  k.kullanim_notu,
  rct.raporlu,
  rct.rapor_bitis,
  k.adet
FROM doz_plani d
JOIN recete_kalem k ON k.id = d.recete_kalem_id
JOIN recete rct ON rct.id = k.recete_id
JOIN ilac i ON i.id = k.ilac_id
JOIN kullanici h ON h.id = rct.hasta_id
WHERE d.durum <> 'iptal'
  AND (
    d.planlanan_zaman::date = current_date
    OR (d.durum IN ('bekliyor', 'kacirildi') AND d.planlanan_zaman < now())
  );

CREATE OR REPLACE VIEW v_uyum_ozeti AS
SELECT
  h.id AS hasta_id,
  h.ad || ' ' || h.soyad AS hasta_ad,
  fn_uyum_yuzdesi(h.id) AS uyum_yuzdesi,
  count(d.id) FILTER (WHERE d.durum = 'kacirildi') AS kacirilan,
  count(d.id) FILTER (WHERE d.durum IN ('alindi', 'gec')) AS alinan,
  count(d.id) FILTER (
    WHERE d.planlanan_zaman <= now() AND d.durum <> 'iptal'
  ) AS vadesi_gelen
FROM kullanici h
JOIN rol r ON r.id = h.rol_id AND r.kod = 'hasta'
LEFT JOIN recete rc ON rc.hasta_id = h.id
LEFT JOIN recete_kalem k ON k.recete_id = rc.id
LEFT JOIN doz_plani d ON d.recete_kalem_id = k.id
GROUP BY h.id, h.ad, h.soyad;

CREATE OR REPLACE VIEW v_doktor_paneli AS
SELECT
  dh.doktor_id,
  dh.hasta_id,
  h.ad,
  h.soyad,
  fn_tc_maskele(h.tc_kimlik) AS tc_maskeli,
  fn_uyum_yuzdesi(dh.hasta_id) AS uyum_yuzdesi,
  (
    SELECT count(*)
    FROM doz_plani d
    JOIN recete_kalem k ON k.id = d.recete_kalem_id
    JOIN recete r ON r.id = k.recete_id
    WHERE r.hasta_id = dh.hasta_id
      AND d.durum = 'kacirildi'
  ) AS acik_kacirilan,
  dh.baslangic
FROM doktor_hasta dh
JOIN kullanici h ON h.id = dh.hasta_id
WHERE dh.aktif;

CREATE OR REPLACE VIEW v_yakin_yetkileri AS
SELECT
  y.id,
  y.hasta_id,
  hasta.ad || ' ' || hasta.soyad AS hasta_ad,
  y.yakin_id,
  yakin.ad || ' ' || yakin.soyad AS yakin_ad,
  yakin.eposta AS yakin_eposta,
  y.iliski,
  y.icme_yetkisi
FROM yakinlik y
JOIN kullanici hasta ON hasta.id = y.hasta_id
JOIN kullanici yakin ON yakin.id = y.yakin_id;

CREATE OR REPLACE VIEW v_asi_takip AS
SELECT
  k.id AS kayit_id,
  k.hasta_id,
  h.ad || ' ' || h.soyad AS hasta_ad,
  h.dogum_tarihi,
  t.kod,
  t.ad AS asi_ad,
  t.doz_sirasi,
  t.zorunlu,
  k.planlanan_tarih,
  k.uygulanan_tarih,
  k.uygulayan,
  CASE
    WHEN k.durum = 'uygulandi' THEN 'uygulandi'
    WHEN k.durum = 'atlandi' THEN 'atlandi'
    WHEN k.planlanan_tarih < current_date THEN 'gecikti'
    WHEN k.planlanan_tarih <= current_date + 30 THEN 'yaklasiyor'
    ELSE 'planlandi'
  END AS gorunen_durum
FROM asi_kaydi k
JOIN asi_tanim t ON t.id = k.asi_tanim_id
JOIN kullanici h ON h.id = k.hasta_id;
