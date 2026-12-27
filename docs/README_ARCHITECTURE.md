# e-Ilac - Mimari ve Entegrasyon Rehberi

Bu dokuman, platformun 6 katmanli SOA yapisini, API Gateway sorumluluklarini, veritabani katmanini ve kontrat temelli entegrasyon kurallarini tanimlar.

## 1) 6 Katmanli SOA

| Katman | Teknoloji | Klasor |
|---|---|---|
| Sunum | Web: Vue.js + Tailwind; mobil uygulama aynı Gateway REST API'sini kullanır | `frontend/` |
| API Gateway | Java 17+, Spring Boot, Spring Cloud Gateway, JWT | `gateway/` |
| Is Servisleri | gRPC ve HTTP servisleri | `services/doz`, `services/prospektus`, `services/takip`, `services/yakin`, `services/asi`, `services/ilac-tanima` |
| Dis Servis Entegrasyonu | SOAP/WSDL | `services/ilac-radar` |
| Veri Katmani | MS SQL Server 2022 (T-SQL) | `database/` |
| Analitik Katman | `dw` semasi, ETL, SSIS, SSAS OLAP | `database/06_veri_ambari.sql`, `database/24_ambar_vital_boyut.sql`, `ssis/`, `docs/VTYS.md` |

Ortak kontratlar: `proto/doz.proto`, `services/ilac-radar/wsdl/ilacradar.wsdl`, `docs/kontratlar/gateway-openapi.yaml`, `registry/hizmetler.json`.

## 2) API Gateway (`gateway/`)

Gateway temel gorevleri:
- JWT kimlik dogrulama ve rol bazli erisim kontrolu
- Servis yonlendirme (`/api/prospektus/**`, `/api/ilacradar/**`, `/api/takip/**`, `/api/yakin/**`, `/api/asi/**`, `/api/ilac-tanima/**`, `/api/dis/openfda/**`)
- REST->gRPC koprusu (`/api/doz/**`)
- Istek hizi sinirlama (rate limiting)
- Korelasyon kimligi ve kimlik basliklari aktarimi
- Saglik denetimi (`/api/health` ve `/actuator/health`)

### Temel endpointler
- `GET /api/health` (acik)
- `POST /api/auth/giris` (acik)
- `POST /api/auth/kayit` (acik)
- `POST /api/auth/kullanicilar` (ADMIN): doktor, eczacı veya admin hesabı açar
- `POST /api/auth/sifre-unuttum` (acik)
- `POST /api/auth/sifre-sifirla` (acik)
- `GET /api/auth/ben` (JWT)
- `GET /api/auth/hastalar` (JWT): kullanıcının erişebildiği hastalar ve `hastaId` değerleri
- `GET /api/randevular?hastaId=` (JWT): randevular ve kontrol tarihleri (`dbo.vw_Randevular`: `dbo.Randevu` + `dbo.Recete.KontrolTarihi`); yanıtta MHRS adresi `mhrsUrl`
- `POST /api/randevular` (JWT): MHRS'de alınan randevuyu kaydeder (`dbo.sp_RandevuEkle`)
- `POST /api/randevular/{randevuId}/iptal` (JWT): randevuyu iptal eder (`dbo.sp_RandevuIptal`)
- `GET /api/servisler` (JWT)
- `GET /api/doz/saglik` (JWT)
- `POST /api/doz/{dozId}/alindi` (JWT)
- `POST /api/doz/{dozId}/ertele` (JWT)
- `GET /api/doz/hasta/{hastaId}/bugun`, `GET /api/doz/hasta/{hastaId}/gecmis` (JWT)
- `POST /api/doz/uyarilar/calistir` (ADMIN)
- `* /api/takip/**` (JWT, `/saglik` acik, `/yonetim/**` ADMIN)
- `* /api/yakin/**` (JWT, `/saglik` acik)
- `* /api/asi/**` (JWT, `/saglik` ve `/takvim` acik, `/yonetim/**` ADMIN)
- `* /api/ilac-tanima/**` (JWT, `/saglik` ve `/kamera` acik, `/yonetim/**` ADMIN)
- `* /api/prospektus/**` (JWT, `/saglik` acik)
- `* /api/ilacradar/**` (JWT, `/wsdl` ve `/saglik` acik)
- `GET /api/dis/openfda/**` (JWT, kimlik basligi disari iletilmez)
- `GET /api/raporlar/kpi` (ADMIN, DOKTOR), `POST /api/raporlar/kpi/yenile` (ADMIN) - TakipServisi
- `GET /api/raporlar/olap` (ADMIN, DOKTOR) - SSAS çok boyutlu küp

## 3) Veritabani Katmani (`database/`)

MSSQL scriptleri sirasiyla uygulanir:
- `00_veritabani.sql`
- `01_tablolar.sql`
- `02_indeksler.sql`
- `03_fonksiyonlar.sql`
- `04_gorunumler.sql`
- `05_sakli_yordamlar.sql`
- `06_veri_ambari.sql`
- `07_guvenlik.sql`
- `08_ornek_veri.sql`
- `10_titck_ilac_katalogu.sql`
- `11_doz_rapor_takip.sql` (doz hatirlatma/erteleme, raporlu ilac ve doktor takibi)
- `13_randevu_ve_hasta_listesi.sql` (kontrol randevulari gorunumu ve kullanicinin hastalari)
- `14_demo_barkod_duzeltme.sql` (eski demo barkodunun TITCK kaydiyla cakismasini giderir)
- `15_randevu_tablosu.sql` (randevu tablosu, kayit ve iptal yordamlari, birlesik randevu gorunumu)
- `16_yakin_asi_ilac_tanima.sql` (yasli yakini onay matrisi, 2026 cocuk asi takvimi, ilac tanima / AI prospektus ozeti)
- `18_ilacradar_eczane.sql` (eczaci-eczane baglantisi, Manisa eczaneleri, `dbo.fn_EczaciEczaneYetkisi`)
- `19_vital_kpi.sql` (vital olcum kaydi/ozeti, KPI yenileme)
- `21_auth_kayit_sifre.sql`, `22_yakin_kendi_hasta.sql`
- `23_ornek_vital_yenile.sql`, `24_ambar_vital_boyut.sql`, `25_olap_ssas_baglanti.sql`
- `26_doktor_hasta_ayirtma.sql`, `27_prospektus_onbellek.sql`, `28_kubkt.sql`
- `09_dogrulama.sql`, `12_dogrulama_doz_takip.sql`, `17_dogrulama_yakin_asi.sql`, `20_dogrulama_vital_kpi.sql`

TİTCK xlsx aktarımı (`npm run db:ilac-aktar`) `dbo.Ilac` kataloğunu doldurur. KÜB/KT indeksi `npm run db:kubkt-indeks` ile gelir; KT metni ilaç ilk açılınca `dbo.ProspektusBelge` tablosuna yazılır.

Kurulum:
```bash
npm run db:kur
npm run db:dogrula
```

Mevcut veritabanini silmeden yeni scriptleri uygulamak icin (TITCK ilac katalogu korunur):

```bash
npm run db:guncelle
```

## 4) Kontrat ve Yol Tutarliligi

- Kontrat degisiklikleri once kontrat dosyalarinda yapilir.
- `registry/hizmetler.json` ile `gateway/src/main/resources/application.yml` uyumlu tutulur.
- `/api/takip/**` route'u TakipServisi'ne baglidir (vital olcumler dahil). Asi ve yakin uclari ayri servislerdedir (`/api/asi/**`, `/api/yakin/**`).
- KPI endpoint adi standarttir: `/api/raporlar/kpi`.
- OLAP küp ucu: `/api/raporlar/olap`. VTYS ayrıntısı: `docs/VTYS.md`.

## 5) API giris noktasi

Calisan API giris noktasi `gateway/` altindaki Spring Boot uygulamasidir.
