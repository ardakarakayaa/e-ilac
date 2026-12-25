# e-Ilac

e-Ilac, 6 katmanli SOA yaklasimiyla gelistirilen dijital ilac takip ve saglik platformudur.

## Katmanlar ve Moduller

| Klasor | Icerik |
|---|---|
| `frontend/` | Web istemci uygulamasi (Vue.js + Tailwind). Mobil uygulama ayni Gateway REST API'sini kullanir |
| `gateway/` | Java Spring Boot API Gateway (JWT, route yonlendirme, rate limit, REST->gRPC koprusu, `/api/health`) |
| `services/doz/` | Akilli doz hatirlatici ve gec doz kaydirma servisi (gRPC) |
| `services/prospektus/` | Prospektus servisi (HTTP/JSON) |
| `services/takip/` | Raporlu ilac, doktor takibi, vital olcum ve KPI raporu + bildirim kutusu (HTTP/JSON) |
| `services/yakin/` | Yasli yakini onay ve yetki matrisi: yakin ekle/cikar, "ilacini icti mi" durumu, yakinin ilac eklemesi (HTTP/JSON) |
| `services/asi/` | Cocuk asi takvimi (2026 ulusal takvim) ve ebeveyn takibi + asi hatirlatmalari (HTTP/JSON) |
| `services/ilac-tanima/` | Ilac tanima (barkod / karekod / kamera fotografi) ve resmi prospektusun AI ozeti + sesli okuma sayfasi (HTTP/JSON) |
| `services/ilac-radar/` | IlacRadar SOAP/WSDL servisi |
| `database/` | MS SQL Server sema, indeks, view, SP, UDF, guvenlik, ETL/OLAP |
| `proto/` | gRPC kontratlari |
| `registry/` | Servis kaydi ve entegrasyon metaverisi |
| `docs/kontratlar/` | REST/SOAP/gRPC kontrat dokumantasyonu |
| `docs/` | Mimari ve entegrasyon rehberleri |

## Hizli Baslangic

```bash
cp .env.example .env
cd gateway && ./mvnw spring-boot:run
```

Veritabani kurulum ve dogrulama adimlari:

```bash
npm run db:kur
npm run db:dogrula
```

Mevcut veritabanini ve aktarilmis TITCK ilac listesini silmeden guncellemek icin:

```bash
npm run db:guncelle
```

## Dokumantasyon

- Mimari ve entegrasyon: `docs/README_ARCHITECTURE.md`
- TITCK ilac listesi aktarimi (ETL): `docs/TITCK_ILAC_AKTARIM.md`
- Servis kontratlari: `docs/kontratlar/SERVIS_KONTRATLARI.md`
- Gelistirme kurallari: `CONTRIBUTING.md`
- Gelistirme ortami kurulumu: `docs/KURULUM.md`
- Servis rehberi (ortak kurallar): `docs/SERVIS_REHBERI.md`
- Kalan is akislari ve devam noktasi: `docs/IS_AKISLARI.md`
