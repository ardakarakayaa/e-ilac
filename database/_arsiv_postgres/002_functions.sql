-- Kullanıcı tanımlı fonksiyonlar (en az 2) ve bütünlük tetikleyicisi.

CREATE OR REPLACE FUNCTION fn_tc_maskele(p_tc text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_tc IS NULL OR length(p_tc) < 5 THEN NULL
    ELSE substr(p_tc, 1, 3) || '******' || right(p_tc, 2)
  END;
$$;

CREATE OR REPLACE FUNCTION fn_uyum_yuzdesi(p_hasta_id bigint)
RETURNS numeric
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(
    round(
      100.0 * count(*) FILTER (WHERE d.durum IN ('alindi', 'gec'))
      / NULLIF(count(*), 0),
      1
    ),
    0
  )
  FROM doz_plani d
  JOIN recete_kalem k ON k.id = d.recete_kalem_id
  JOIN recete r ON r.id = k.recete_id
  WHERE r.hasta_id = p_hasta_id
    AND d.planlanan_zaman <= now()
    AND d.durum <> 'iptal';
$$;

CREATE OR REPLACE FUNCTION fn_icme_yetkisi(p_hasta_id bigint, p_kullanici_id bigint)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT p_hasta_id = p_kullanici_id
    OR EXISTS (
      SELECT 1
      FROM yakinlik y
      WHERE y.hasta_id = p_hasta_id
        AND y.yakin_id = p_kullanici_id
        AND y.icme_yetkisi
    );
$$;

CREATE OR REPLACE FUNCTION fn_yakin_rol_kontrol()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM kullanici k
    JOIN rol r ON r.id = k.rol_id
    WHERE k.id = NEW.yakin_id
      AND r.kod IN ('yakin', 'hasta')
  ) THEN
    RAISE EXCEPTION 'yakin hesabi hasta veya yakin rolunde olmali';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_yakin_rol
BEFORE INSERT OR UPDATE ON yakinlik
FOR EACH ROW
EXECUTE FUNCTION fn_yakin_rol_kontrol();
