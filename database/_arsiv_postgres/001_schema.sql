-- e-ilaç operasyonel şema
-- VTYS: PostgreSQL. En az 6 varlık, 3NF, anahtarlar, beşten fazla kısıt, sorgu indeksleri.

SET TIME ZONE 'Europe/Istanbul';

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE rol (
  id smallserial PRIMARY KEY,
  kod varchar(20) NOT NULL UNIQUE,
  ad varchar(40) NOT NULL
);

CREATE TABLE kullanici (
  id bigserial PRIMARY KEY,
  ad varchar(60) NOT NULL,
  soyad varchar(60) NOT NULL,
  eposta varchar(120) NOT NULL,
  sifre_hash text NOT NULL,
  rol_id smallint NOT NULL REFERENCES rol (id),
  tc_kimlik char(11),
  telefon varchar(20),
  dogum_tarihi date,
  aktif boolean NOT NULL DEFAULT true,
  olusturma timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_kullanici_eposta UNIQUE (eposta),
  CONSTRAINT ck_kullanici_eposta CHECK (eposta ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  CONSTRAINT ck_kullanici_tc CHECK (tc_kimlik IS NULL OR tc_kimlik ~ '^[0-9]{11}$')
);

CREATE UNIQUE INDEX ux_kullanici_tc ON kullanici (tc_kimlik) WHERE tc_kimlik IS NOT NULL;

CREATE TABLE hasta_profil (
  kullanici_id bigint PRIMARY KEY REFERENCES kullanici (id) ON DELETE CASCADE,
  kan_grubu varchar(3),
  kronik_not text,
  cocuk boolean NOT NULL DEFAULT false,
  CONSTRAINT ck_kan_grubu CHECK (
    kan_grubu IS NULL OR kan_grubu IN ('0+', '0-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-')
  )
);

CREATE TABLE yakinlik (
  id bigserial PRIMARY KEY,
  hasta_id bigint NOT NULL REFERENCES kullanici (id),
  yakin_id bigint NOT NULL REFERENCES kullanici (id),
  iliski varchar(40) NOT NULL,
  icme_yetkisi boolean NOT NULL DEFAULT false,
  olusturma timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_yakin_farkli CHECK (hasta_id <> yakin_id),
  CONSTRAINT uq_yakinlik UNIQUE (hasta_id, yakin_id)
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
  form varchar(40) NOT NULL,
  uretici varchar(120),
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
  CONSTRAINT ck_rapor_tutarlilik CHECK (
    (
      raporlu = false
      AND rapor_bitis IS NULL
      AND rapor_baslangic IS NULL
    )
    OR (
      raporlu = true
      AND rapor_baslangic IS NOT NULL
      AND rapor_bitis IS NOT NULL
      AND rapor_bitis >= rapor_baslangic
    )
  )
);

CREATE TABLE recete_kalem (
  id bigserial PRIMARY KEY,
  recete_id bigint NOT NULL REFERENCES recete (id) ON DELETE CASCADE,
  ilac_id bigint NOT NULL REFERENCES ilac (id),
  adet integer NOT NULL,
  gunluk_doz integer NOT NULL,
  baslangic date NOT NULL,
  bitis date NOT NULL,
  saatler time[] NOT NULL,
  kullanim_notu text,
  CONSTRAINT ck_adet CHECK (adet > 0 AND adet <= 500),
  CONSTRAINT ck_gunluk_doz CHECK (gunluk_doz BETWEEN 1 AND 8),
  CONSTRAINT ck_kalem_tarih CHECK (bitis >= baslangic),
  CONSTRAINT ck_saat_sayisi CHECK (cardinality(saatler) = gunluk_doz)
);

CREATE TABLE doz_plani (
  id bigserial PRIMARY KEY,
  recete_kalem_id bigint NOT NULL REFERENCES recete_kalem (id) ON DELETE CASCADE,
  sira integer NOT NULL,
  planlanan_zaman timestamptz NOT NULL,
  gerceklesen_zaman timestamptz,
  durum varchar(20) NOT NULL DEFAULT 'bekliyor',
  kaydirma_dakika integer NOT NULL DEFAULT 0,
  uyari_sayisi integer NOT NULL DEFAULT 0,
  isaretleyen_id bigint REFERENCES kullanici (id),
  CONSTRAINT uq_doz_sira UNIQUE (recete_kalem_id, sira),
  CONSTRAINT ck_doz_durum CHECK (durum IN ('bekliyor', 'alindi', 'gec', 'kacirildi', 'iptal')),
  CONSTRAINT ck_uyari_sayisi CHECK (uyari_sayisi BETWEEN 0 AND 5),
  CONSTRAINT ck_kaydirma CHECK (kaydirma_dakika >= 0)
);

CREATE TABLE bildirim (
  id bigserial PRIMARY KEY,
  kullanici_id bigint NOT NULL REFERENCES kullanici (id),
  doz_plani_id bigint REFERENCES doz_plani (id) ON DELETE SET NULL,
  tur varchar(20) NOT NULL,
  mesaj text NOT NULL,
  olusturma timestamptz NOT NULL DEFAULT now(),
  okundu boolean NOT NULL DEFAULT false,
  CONSTRAINT ck_bildirim_tur CHECK (tur IN ('doz', 'gecikme', 'tekrar', 'asi', 'sistem'))
);

CREATE TABLE asi_tanim (
  id smallserial PRIMARY KEY,
  kod varchar(20) NOT NULL,
  ad varchar(80) NOT NULL,
  doz_sirasi smallint NOT NULL,
  ay_offset smallint NOT NULL,
  zorunlu boolean NOT NULL DEFAULT true,
  CONSTRAINT uq_asi_doz UNIQUE (kod, doz_sirasi),
  CONSTRAINT ck_asi_ay CHECK (ay_offset BETWEEN 0 AND 216),
  CONSTRAINT ck_asi_sira CHECK (doz_sirasi >= 1)
);

CREATE TABLE asi_kaydi (
  id bigserial PRIMARY KEY,
  hasta_id bigint NOT NULL REFERENCES kullanici (id),
  asi_tanim_id smallint NOT NULL REFERENCES asi_tanim (id),
  planlanan_tarih date NOT NULL,
  uygulanan_tarih date,
  durum varchar(20) NOT NULL DEFAULT 'planlandi',
  uygulayan varchar(120),
  CONSTRAINT uq_asi_hasta UNIQUE (hasta_id, asi_tanim_id),
  CONSTRAINT ck_asi_durum CHECK (durum IN ('planlandi', 'uygulandi', 'gecikti', 'atlandi')),
  CONSTRAINT ck_asi_uygulama CHECK (
    (durum = 'uygulandi' AND uygulanan_tarih IS NOT NULL)
    OR durum <> 'uygulandi'
  )
);

CREATE TABLE chatbot_mesaj (
  id bigserial PRIMARY KEY,
  kullanici_id bigint NOT NULL REFERENCES kullanici (id),
  ilac_id bigint REFERENCES ilac (id),
  soru text NOT NULL,
  cevap text NOT NULL,
  olusturma timestamptz NOT NULL DEFAULT now()
);

-- Sorgu performansı: bekleyen dozlar, hasta reçetesi, okunmamış bildirim, barkod zaten unique.
CREATE INDEX idx_doz_bekleyen ON doz_plani (planlanan_zaman) WHERE durum = 'bekliyor';
CREATE INDEX idx_doz_kalem ON doz_plani (recete_kalem_id);
CREATE INDEX idx_recete_hasta ON recete (hasta_id);
CREATE INDEX idx_recete_doktor ON recete (doktor_id);
CREATE INDEX idx_bildirim_kullanici ON bildirim (kullanici_id, okundu, olusturma DESC);
CREATE INDEX idx_ilac_ad ON ilac (lower(ad));
CREATE INDEX idx_asi_hasta ON asi_kaydi (hasta_id, planlanan_tarih);
CREATE INDEX idx_yakin_yakin ON yakinlik (yakin_id);
CREATE INDEX idx_doktor_hasta_hasta ON doktor_hasta (hasta_id);

COMMENT ON TABLE kullanici IS 'Hasta, yakın, doktor ve eczacı hesapları.';
COMMENT ON TABLE doz_plani IS 'Her bir planlı doz. Geç içilince sonraki satırlar prosedürle kayar.';
COMMENT ON INDEX idx_doz_bekleyen IS 'Yalnızca bekleyen dozları tarayan kısmi indeks. Uyarı taraması bunu kullanır.';
