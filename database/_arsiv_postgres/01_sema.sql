-- e-ilaç operasyonel şema
-- 3NF: ilaç kimliği, reçete, doz olayı, aşı tanımı ve aşı kaydı ayrı varlıklardır.
-- Aynı bilgi (ad, barkod, prospektüs) doz satırında tekrarlanmaz.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE rol (
  id smallserial PRIMARY KEY,
  ad varchar(30) NOT NULL UNIQUE
);

CREATE TABLE kullanici (
  id bigserial PRIMARY KEY,
  ad varchar(60) NOT NULL,
  soyad varchar(60) NOT NULL,
  eposta varchar(120) NOT NULL UNIQUE,
  sifre_hash text NOT NULL,
  rol_id smallint NOT NULL REFERENCES rol (id),
  tc_kimlik char(11),
  telefon varchar(20),
  dogum_tarihi date,
  aktif boolean NOT NULL DEFAULT true,
  olusturma timestamptz NOT NULL DEFAULT now(),
  guncelleme timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_kullanici_eposta CHECK (eposta ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  CONSTRAINT ck_kullanici_tc CHECK (tc_kimlik IS NULL OR tc_kimlik ~ '^[0-9]{11}$')
);

CREATE UNIQUE INDEX ux_kullanici_tc ON kullanici (tc_kimlik) WHERE tc_kimlik IS NOT NULL;

CREATE TABLE hasta_profil (
  kullanici_id bigint PRIMARY KEY REFERENCES kullanici (id),
  kan_grubu varchar(3),
  alerji text,
  kronik_not text,
  CONSTRAINT ck_kan CHECK (
    kan_grubu IS NULL OR kan_grubu IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', '0+', '0-')
  )
);

-- Yakının hastaya göre ilişkisi ve "içti / içmedi" yetkisi.
CREATE TABLE yakinlik (
  id bigserial PRIMARY KEY,
  hasta_id bigint NOT NULL REFERENCES kullanici (id),
  yakin_id bigint NOT NULL REFERENCES kullanici (id),
  iliski varchar(20) NOT NULL,
  icme_yetkisi boolean NOT NULL DEFAULT false,
  olusturma timestamptz NOT NULL DEFAULT now(),
  guncelleme timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_yakin_farkli CHECK (hasta_id <> yakin_id),
  CONSTRAINT ck_yakin_iliski CHECK (iliski IN ('es', 'cocuk', 'ebeveyn', 'kardes', 'bakici', 'diger')),
  CONSTRAINT uq_yakin UNIQUE (hasta_id, yakin_id)
);

CREATE TABLE doktor_hasta (
  doktor_id bigint NOT NULL REFERENCES kullanici (id),
  hasta_id bigint NOT NULL REFERENCES kullanici (id),
  baslangic date NOT NULL DEFAULT current_date,
  aktif boolean NOT NULL DEFAULT true,
  PRIMARY KEY (doktor_id, hasta_id),
  CONSTRAINT ck_doktor_farkli CHECK (doktor_id <> hasta_id)
);

CREATE TABLE ilac (
  id bigserial PRIMARY KEY,
  barkod varchar(32) NOT NULL UNIQUE,
  ad varchar(160) NOT NULL,
  etken_madde varchar(160) NOT NULL,
  form varchar(60) NOT NULL,
  olusturma timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE prospektus (
  ilac_id bigint PRIMARY KEY REFERENCES ilac (id) ON DELETE CASCADE,
  endikasyon text NOT NULL,
  ne_zaman text NOT NULL,
  saat_onerisi text NOT NULL,
  aclik_tokluk text NOT NULL,
  yan_etki text NOT NULL,
  uyarilar text NOT NULL,
  kaynak text NOT NULL
);

CREATE TABLE recete (
  id bigserial PRIMARY KEY,
  hasta_id bigint NOT NULL REFERENCES kullanici (id),
  doktor_id bigint REFERENCES kullanici (id),
  recete_tarihi date NOT NULL DEFAULT current_date,
  raporlu boolean NOT NULL DEFAULT false,
  rapor_baslangic date,
  rapor_bitis date,
  notlar text,
  CONSTRAINT ck_rapor CHECK (
    NOT raporlu OR (rapor_bitis IS NOT NULL AND rapor_baslangic IS NOT NULL AND rapor_bitis >= rapor_baslangic)
  )
);

CREATE TABLE recete_kalem (
  id bigserial PRIMARY KEY,
  recete_id bigint NOT NULL REFERENCES recete (id),
  ilac_id bigint NOT NULL REFERENCES ilac (id),
  adet integer NOT NULL,
  gunluk_doz integer NOT NULL,
  baslangic date NOT NULL,
  bitis date NOT NULL,
  saatler time[] NOT NULL,
  kullanim_notu text,
  CONSTRAINT ck_adet CHECK (adet > 0 AND adet <= 1000),
  CONSTRAINT ck_gunluk CHECK (gunluk_doz BETWEEN 1 AND 8),
  CONSTRAINT ck_tarih CHECK (bitis >= baslangic),
  CONSTRAINT ck_saat_sayisi CHECK (cardinality(saatler) = gunluk_doz)
);

CREATE TABLE doz_plani (
  id bigserial PRIMARY KEY,
  recete_kalem_id bigint NOT NULL REFERENCES recete_kalem (id),
  planlanan_zaman timestamptz NOT NULL,
  gerceklesen_zaman timestamptz,
  durum varchar(20) NOT NULL DEFAULT 'bekliyor',
  kaydirma_dakika integer NOT NULL DEFAULT 0,
  uyari_sayisi integer NOT NULL DEFAULT 0,
  isaretleyen_id bigint REFERENCES kullanici (id),
  guncelleme timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_doz_durum CHECK (durum IN ('bekliyor', 'alindi', 'gec', 'kacirildi', 'iptal')),
  CONSTRAINT ck_uyari CHECK (uyari_sayisi BETWEEN 0 AND 5),
  CONSTRAINT ck_kaydirma CHECK (kaydirma_dakika >= 0),
  CONSTRAINT uq_doz_an UNIQUE (recete_kalem_id, planlanan_zaman)
);

CREATE TABLE bildirim (
  id bigserial PRIMARY KEY,
  kullanici_id bigint NOT NULL REFERENCES kullanici (id),
  doz_plani_id bigint REFERENCES doz_plani (id),
  tur varchar(20) NOT NULL,
  mesaj text NOT NULL,
  olusturma timestamptz NOT NULL DEFAULT now(),
  okundu boolean NOT NULL DEFAULT false,
  CONSTRAINT ck_bildirim_tur CHECK (tur IN ('doz', 'gecikme', 'asi', 'sistem'))
);

CREATE TABLE asi_tanim (
  id smallserial PRIMARY KEY,
  kod varchar(20) NOT NULL,
  ad varchar(120) NOT NULL,
  doz_sirasi smallint NOT NULL,
  ay_offset smallint NOT NULL,
  zorunlu boolean NOT NULL DEFAULT true,
  CONSTRAINT ck_asi_ay CHECK (ay_offset BETWEEN 0 AND 240),
  CONSTRAINT ck_asi_sira CHECK (doz_sirasi BETWEEN 1 AND 10),
  CONSTRAINT uq_asi_tanim UNIQUE (kod, doz_sirasi)
);

CREATE TABLE asi_kaydi (
  id bigserial PRIMARY KEY,
  hasta_id bigint NOT NULL REFERENCES kullanici (id),
  asi_tanim_id smallint NOT NULL REFERENCES asi_tanim (id),
  planlanan_tarih date NOT NULL,
  uygulanan_tarih date,
  durum varchar(20) NOT NULL DEFAULT 'planlandi',
  guncelleme timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_asi_durum CHECK (durum IN ('planlandi', 'uygulandi', 'gecikti', 'atlandi')),
  CONSTRAINT uq_asi_kaydi UNIQUE (hasta_id, asi_tanim_id)
);

CREATE TABLE chatbot_mesaj (
  id bigserial PRIMARY KEY,
  kullanici_id bigint NOT NULL REFERENCES kullanici (id),
  ilac_id bigint REFERENCES ilac (id),
  soru text NOT NULL,
  cevap text NOT NULL,
  olusturma timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE dis_servis_log (
  id bigserial PRIMARY KEY,
  servis varchar(40) NOT NULL,
  islem varchar(40) NOT NULL,
  istek text NOT NULL,
  cevap text,
  olusturma timestamptz NOT NULL DEFAULT now()
);

-- Sorgu performansı: bekleyen doz taraması, barkod araması, bildirim kutusu, aşı listesi.
CREATE INDEX idx_doz_bekleyen ON doz_plani (planlanan_zaman) WHERE durum = 'bekliyor';
CREATE INDEX idx_doz_kalem ON doz_plani (recete_kalem_id, planlanan_zaman);
CREATE INDEX idx_recete_hasta ON recete (hasta_id, recete_tarihi DESC);
CREATE INDEX idx_bildirim_kutu ON bildirim (kullanici_id, okundu, olusturma DESC);
CREATE INDEX idx_ilac_ad ON ilac (lower(ad));
CREATE INDEX idx_ilac_etken ON ilac (lower(etken_madde));
CREATE INDEX idx_asi_hasta ON asi_kaydi (hasta_id, planlanan_tarih);
CREATE INDEX idx_yakin_yakin ON yakinlik (yakin_id);
CREATE INDEX idx_doktor_hasta_doktor ON doktor_hasta (doktor_id) WHERE aktif;

CREATE OR REPLACE FUNCTION fn_guncelleme_zamani()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.guncelleme := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_kullanici_guncelleme
  BEFORE UPDATE ON kullanici
  FOR EACH ROW EXECUTE FUNCTION fn_guncelleme_zamani();

CREATE TRIGGER trg_yakinlik_guncelleme
  BEFORE UPDATE ON yakinlik
  FOR EACH ROW EXECUTE FUNCTION fn_guncelleme_zamani();

CREATE TRIGGER trg_doz_guncelleme
  BEFORE UPDATE ON doz_plani
  FOR EACH ROW EXECUTE FUNCTION fn_guncelleme_zamani();

CREATE TRIGGER trg_asi_guncelleme
  BEFORE UPDATE ON asi_kaydi
  FOR EACH ROW EXECUTE FUNCTION fn_guncelleme_zamani();

-- Referans bütünlüğü: reçeteye bağlanmış ilaç silinemez.
CREATE OR REPLACE FUNCTION fn_ilac_silinemez()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM recete_kalem WHERE ilac_id = OLD.id) THEN
    RAISE EXCEPTION 'recetede kullanilan ilac silinemez';
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER trg_ilac_silinemez
  BEFORE DELETE ON ilac
  FOR EACH ROW EXECUTE FUNCTION fn_ilac_silinemez();
