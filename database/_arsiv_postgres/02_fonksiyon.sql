-- Maskeleme: kimlik numarasının ortası uygulama dışına çıkmaz.
CREATE OR REPLACE FUNCTION fn_tc_maskele(p_tc text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_tc IS NULL OR length(p_tc) < 11 THEN NULL
    ELSE substr(p_tc, 1, 3) || '*****' || substr(p_tc, 9, 3)
  END;
$$;

-- Son ana kadarki dozların alındı / geç alındı oranı.
CREATE OR REPLACE FUNCTION fn_uyum_yuzdesi(p_hasta bigint)
RETURNS numeric
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(ROUND(
    100.0 * COUNT(*) FILTER (WHERE d.durum IN ('alindi', 'gec'))
      / NULLIF(COUNT(*), 0),
    1
  ), 0)
  FROM doz_plani d
  JOIN recete_kalem k ON k.id = d.recete_kalem_id
  JOIN recete r ON r.id = k.recete_id
  WHERE r.hasta_id = p_hasta
    AND d.planlanan_zaman < now()
    AND d.durum <> 'iptal';
$$;
