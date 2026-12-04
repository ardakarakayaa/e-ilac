-- Saklı yordamlar. Geç alınan doz sonraki rutini kaydırır. Kaçırılan doz tekrar uyarı üretir.

CREATE OR REPLACE PROCEDURE sp_doz_plani_olustur(
  IN p_kalem_id bigint,
  OUT p_eklenen integer
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_bas date;
  v_bit date;
  v_saatler time[];
  v_gun date;
  v_saat time;
  v_sira integer := 0;
  v_n integer;
BEGIN
  SELECT baslangic, bitis, saatler
    INTO v_bas, v_bit, v_saatler
  FROM recete_kalem
  WHERE id = p_kalem_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'kalem bulunamadi';
  END IF;

  p_eklenen := 0;
  v_gun := v_bas;
  WHILE v_gun <= v_bit LOOP
    FOREACH v_saat IN ARRAY v_saatler LOOP
      v_sira := v_sira + 1;
      INSERT INTO doz_plani (recete_kalem_id, sira, planlanan_zaman)
      VALUES (p_kalem_id, v_sira, v_gun + v_saat)
      ON CONFLICT (recete_kalem_id, sira) DO NOTHING;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      p_eklenen := p_eklenen + v_n;
    END LOOP;
    v_gun := v_gun + 1;
  END LOOP;
END;
$$;

CREATE OR REPLACE PROCEDURE sp_doz_alindi(
  IN p_doz_id bigint,
  IN p_isaretleyen bigint,
  IN p_zaman timestamptz,
  OUT p_durum text,
  OUT p_kaydirilan integer,
  OUT p_mesaj text
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_plan timestamptz;
  v_hasta bigint;
  v_kalem bigint;
  v_mevcut text;
  v_gecikme interval;
  v_dakika integer;
BEGIN
  p_kaydirilan := 0;

  SELECT d.planlanan_zaman, d.recete_kalem_id, d.durum, r.hasta_id
    INTO v_plan, v_kalem, v_mevcut, v_hasta
  FROM doz_plani d
  JOIN recete_kalem k ON k.id = d.recete_kalem_id
  JOIN recete r ON r.id = k.recete_id
  WHERE d.id = p_doz_id
  FOR UPDATE OF d;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'doz bulunamadi';
  END IF;

  IF NOT fn_icme_yetkisi(v_hasta, p_isaretleyen) THEN
    RAISE EXCEPTION 'yetkisiz';
  END IF;

  IF v_mevcut IN ('alindi', 'gec', 'iptal') THEN
    RAISE EXCEPTION 'doz zaten islendi';
  END IF;

  v_gecikme := p_zaman - v_plan;
  IF v_gecikme > interval '30 minutes' THEN
    p_durum := 'gec';
    v_dakika := floor(extract(epoch FROM v_gecikme) / 60)::integer;
    UPDATE doz_plani
    SET planlanan_zaman = planlanan_zaman + v_gecikme,
        kaydirma_dakika = kaydirma_dakika + v_dakika
    WHERE recete_kalem_id = v_kalem
      AND durum = 'bekliyor'
      AND id <> p_doz_id
      AND planlanan_zaman >= v_plan;
    GET DIAGNOSTICS p_kaydirilan = ROW_COUNT;
    p_mesaj := 'Doz gec alindi. Sonraki dozlar ' || v_dakika || ' dakika kaydirildi.';
  ELSE
    p_durum := 'alindi';
    p_mesaj := 'Doz zamaninda islendi.';
  END IF;

  UPDATE doz_plani
  SET durum = p_durum,
      gerceklesen_zaman = p_zaman,
      isaretleyen_id = p_isaretleyen
  WHERE id = p_doz_id;

  INSERT INTO bildirim (kullanici_id, doz_plani_id, tur, mesaj)
  SELECT DISTINCT u.kid, p_doz_id,
    CASE WHEN p_durum = 'gec' THEN 'gecikme' ELSE 'doz' END,
    p_mesaj
  FROM (
    SELECT v_hasta AS kid
    UNION
    SELECT yakin_id FROM yakinlik WHERE hasta_id = v_hasta AND icme_yetkisi
  ) u;
END;
$$;

CREATE OR REPLACE PROCEDURE sp_kacirilan_uyarilar(OUT p_yeni integer)
LANGUAGE plpgsql
AS $$
DECLARE
  r record;
BEGIN
  p_yeni := 0;

  FOR r IN
    SELECT d.id, rct.hasta_id, i.ad, d.uyari_sayisi
    FROM doz_plani d
    JOIN recete_kalem k ON k.id = d.recete_kalem_id
    JOIN recete rct ON rct.id = k.recete_id
    JOIN ilac i ON i.id = k.ilac_id
    WHERE d.durum IN ('bekliyor', 'kacirildi')
      AND d.planlanan_zaman < now() - interval '30 minutes'
      AND d.uyari_sayisi < 5
      AND NOT EXISTS (
        SELECT 1
        FROM bildirim b
        WHERE b.doz_plani_id = d.id
          AND b.tur = 'tekrar'
          AND b.olusturma > now() - interval '15 minutes'
      )
  LOOP
    UPDATE doz_plani
    SET durum = 'kacirildi',
        uyari_sayisi = uyari_sayisi + 1
    WHERE id = r.id;

    INSERT INTO bildirim (kullanici_id, doz_plani_id, tur, mesaj)
    SELECT DISTINCT u.kid, r.id, 'tekrar',
      r.ad || ' alinamadi. Uyari ' || (r.uyari_sayisi + 1) || '/5.'
    FROM (
      SELECT r.hasta_id AS kid
      UNION
      SELECT yakin_id FROM yakinlik WHERE hasta_id = r.hasta_id AND icme_yetkisi
    ) u;

    p_yeni := p_yeni + 1;
  END LOOP;
END;
$$;

CREATE OR REPLACE PROCEDURE sp_asi_plani_olustur(
  IN p_hasta_id bigint,
  OUT p_eklenen integer
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_dogum date;
BEGIN
  SELECT dogum_tarihi INTO v_dogum
  FROM kullanici
  WHERE id = p_hasta_id;

  IF v_dogum IS NULL THEN
    RAISE EXCEPTION 'dogum tarihi yok';
  END IF;

  INSERT INTO asi_kaydi (hasta_id, asi_tanim_id, planlanan_tarih, durum)
  SELECT
    p_hasta_id,
    t.id,
    (v_dogum + make_interval(months => t.ay_offset))::date,
    CASE
      WHEN (v_dogum + make_interval(months => t.ay_offset))::date < current_date THEN 'gecikti'
      ELSE 'planlandi'
    END
  FROM asi_tanim t
  ON CONFLICT (hasta_id, asi_tanim_id) DO NOTHING;

  GET DIAGNOSTICS p_eklenen = ROW_COUNT;
END;
$$;
