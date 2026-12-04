-- Yetkilendirme ve maskeleme.
-- eilac_uygulama: API'nin bağlandığı rol. Satır yetkisi uygulama katmanında da denetlenir.
-- eilac_doktor: yalnızca doktor paneli ve takip view'ları.
-- eilac_rapor: ham T.C. ve parola olmayan maskeli view.

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;

CREATE ROLE eilac_uygulama LOGIN PASSWORD 'eilac_uygulama';
CREATE ROLE eilac_doktor LOGIN PASSWORD 'eilac_doktor';
CREATE ROLE eilac_rapor LOGIN PASSWORD 'eilac_rapor';

GRANT USAGE ON SCHEMA public TO eilac_uygulama, eilac_doktor, eilac_rapor;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO eilac_uygulama;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO eilac_uygulama;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO eilac_uygulama;
GRANT EXECUTE ON ALL PROCEDURES IN SCHEMA public TO eilac_uygulama;

GRANT SELECT ON v_doktor_paneli, v_uyum_ozeti, v_asi_takip, v_bugunku_dozlar, v_kullanici_maskeli
  TO eilac_doktor;

GRANT SELECT ON v_kullanici_maskeli, v_uyum_ozeti, v_asi_takip TO eilac_rapor;

-- Rapor rolü tabloya değil, maskeli view'a bakar. Parola ve ham T.C. bu view'da yoktur.
REVOKE ALL ON kullanici FROM eilac_rapor;
REVOKE ALL ON kullanici FROM eilac_doktor;
