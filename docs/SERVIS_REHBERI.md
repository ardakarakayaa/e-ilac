# Servis Rehberi

Tum servislerin uymasi gereken ortak kurallar. Bu dosya yeni karar getirmez; mevcut belgeleri (`CONTRIBUTING.md`, `PROJECT_CONTEXT.md`, `docs/README_ARCHITECTURE.md`, `docs/kontratlar/SERVIS_KONTRATLARI.md`) ve gateway kodunu tek yerde toplar. Celisme olursa kontrat dosyalari ve kod gecerlidir.

> "ONERI - ekip onayi bekliyor" etiketli bolumler henuz karar degildir; kural gibi uygulanmaz.

## 1) Contract-First

1. Once kontrat guncellenir:
   - gRPC: `proto/*.proto`
   - SOAP: `services/ilac-radar/wsdl/*.wsdl`
   - REST: `docs/kontratlar/gateway-openapi.yaml`
2. Sonra kod ve route degisikligi yapilir.
3. `registry/hizmetler.json` ve `gateway/src/main/resources/application.yml` birlikte guncellenir.
4. Kontrat, `registry/` veya `database/` degisen PR'lar `.github/CODEOWNERS` geregi klasor sahibinin onayini ister.

Planned rotalar aktif route gibi sunulmaz; belgede **planned** diye etiketlenir.

## 2) Yeni Servis Ekleme Sirasi

1. **Kontrat:** proto / WSDL / `gateway-openapi.yaml` ve `docs/kontratlar/SERVIS_KONTRATLARI.md` servis matrisi.
2. **`registry/hizmetler.json`:** `ad`, `protokol`, `adres`, `gateway_yolu`, `kontrat`.
3. **`gateway/src/main/resources/application.yml`:** `eilac.servisler.<ad>` altina kayit. HTTP/SOAP kayitlari otomatik route olur (`RouteYapilandirmasi`); gRPC icin gateway'de kopru controller'i gerekir (ornek: `gateway/.../doz/DozController.java`).
   - Alanlar: `sahip`, `protokol`, `uri` (veya gRPC icin `adres`), `yol`, `onek-kirp`, `herkese-acik`, `kimlik-ilet`.
4. **`.env.example`:** adres/port degiskeni eklenir (`registry` ile ayni deger).
5. **`/saglik` ucu:** servis kendi `GET /saglik` ucunu sunar (gRPC servislerde `Ping`, gateway'den `/api/doz/saglik`). Herkese acik olacaksa `herkese-acik` listesine yazilir.
6. Ilgili klasor icin `.github/CODEOWNERS` satiri acilir (sahibi GitHub kullanici adini bildirdikten sonra).

## 3) Gateway Yollari ve Herkese Acik Uclar

Herkese acik (token gerekmez): `GET /api/health`, `POST /api/auth/giris`, `POST /api/auth/kayit`, `POST /api/auth/sifre-unuttum`, `POST /api/auth/sifre-sifirla`, `/actuator/health/**`, `/actuator/info`, `/api/prospektus/saglik`, `/api/ilacradar/wsdl`, `/api/ilacradar/saglik`, `/api/takip/saglik`, `/api/yakin/saglik`, `/api/asi/saglik`, `/api/asi/takvim`, `/api/ilac-tanima/saglik`, `/api/ilac-tanima/kamera`.

Digerleri JWT ister. `ADMIN` rolu: `/api/doz/uyarilar/**`, `/api/takip/yonetim/**`, `/api/asi/yonetim/**`, `/api/ilac-tanima/yonetim/**`, `/api/raporlar/kpi/yenile` ve `/actuator/**`. `ADMIN` veya `DOKTOR`: `/api/raporlar/**`. Kaynak: `GuvenlikYapilandirmasi.java`.

Gateway, `yol` onekini `onek-kirp` kadar segment keserek servise iletir (`/api/prospektus/saglik` -> `/saglik`). Yanita `X-Servis: <servis adi>` basligi eklenir.

## 4) Port ve Servis Tablosu

`registry/hizmetler.json` ve `.env.example` ile birebir:

| Servis | Protokol | Adres | Gateway yolu | Env degiskeni | Durum |
|---|---|---|---|---|---|
| Gateway | REST/JSON | `:8080` | `/api/**` | `GATEWAY_PORT` | Aktif |
| DozServisi | gRPC | `127.0.0.1:50051` | `/api/doz/**` | `DOZ_GRPC_ADRES`, `DOZ_GRPC_PORT` | Aktif |
| ProspektusServisi | HTTP | `http://127.0.0.1:4002` | `/api/prospektus/**` | `PROSPEKTUS_URL`, `PROSPEKTUS_PORT` | Aktif |
| IlacRadarStok | SOAP | `http://127.0.0.1:4003/soap` (WSDL: `/wsdl`) | `/api/ilacradar/**` | `ILACRADAR_URL`, `RADAR_PORT` | Aktif |
| TakipServisi | HTTP | `http://127.0.0.1:4004` | `/api/takip/**`, `/api/raporlar/**` | `TAKIP_URL`, `TAKIP_PORT` | Aktif |
| YakinServisi | HTTP | `http://127.0.0.1:4005` | `/api/yakin/**` | `YAKIN_URL`, `YAKIN_PORT` | Aktif |
| AsiServisi | HTTP | `http://127.0.0.1:4006` | `/api/asi/**` | `ASI_URL`, `ASI_PORT` | Aktif |
| IlacTanimaServisi | HTTP | `http://127.0.0.1:4007` | `/api/ilac-tanima/**` | `ILAC_TANIMA_URL`, `ILAC_TANIMA_PORT` | Aktif (AI: `GEMINI_API_KEY`, yedek `ANTHROPIC_API_KEY`) |
| OpenFDA | HTTPS | `https://api.fda.gov` | `/api/dis/openfda/**` | `OPENFDA_URL` | Aktif |

Not: `registry` IlacRadar adresi `/soap` ile biter; `ILACRADAR_URL` ise yalniz kok adrestir (`http://127.0.0.1:4003`).

IlacRadar'in dagitik stok yapisindaki ic servisler `registry/hizmetler.json` icindeki `ic_hizmetler` listesindedir: kayit defteri `http://127.0.0.1:4100`, eczane stok servisleri `4101`-`4109` (Manisa `ECZ-45-001..006`: `4104`-`4109`). Gateway bu servislere yonlendirme yapmaz. Birlikte baslatmak icin `cd services/ilac-radar && npm run dagitik`.

## 5) Korelasyon Kimligi ve Kimlik Basliklari

Gateway kodundaki gercek basliklar:

| Baslik | Kim ekler | Servisin yapmasi gereken |
|---|---|---|
| `X-Correlation-Id` | `KorelasyonFiltresi`. Istemci gonderdiyse (en fazla 64 karakter) korunur, yoksa UUID uretilir. Yanita da yazilir | Gelen degeri okuyup loglarinda tasimali; baska servise cagri yaparken aynen iletmeli. Veritabani tarafinda `ServisCagriLog.KorelasyonId` ile eslesir |
| `X-Kullanici-Id` | `KimlikBasligiFiltresi` (JWT `sub`). Istemcinin gonderdigi ayni adli baslik her zaman silinir | JWT cozmeden kullanici kimligi olarak bu basliga guvenebilir |
| `X-Kullanici-Rol` | `KimlikBasligiFiltresi` (JWT `rol` claim'i, orn. `HASTA`, `YAKIN`, `ADMIN`) | Rol kontrolu icin kullanir |
| `X-Gateway: e-ilac` | Route filtresi, yalniz `kimlik-ilet` acik servislere | Istege bagli |

Kurallar:
- Servisler bu basliklara yalniz gateway uzerinden gelen isteklerde guvenir; servis portlari disariya acilmamalidir.
- `kimlik-ilet: false` servislere (OpenFDA) `Authorization`, `Cookie` ve kimlik basliklari gonderilmez.
- JSON alan adlari `camelCase`, proto alan adlari `snake_case`.
- Gateway'in rate limit asimi cevabi `429` + `Retry-After` basligidir.

## 6) ONERI - ekip onayi bekliyor: Ortak JSON Hata Formati

Mevcut durum: `gateway-openapi.yaml` hatalari Spring Boot standart govdesiyle tanimlar (`timestamp`, `path`, `status`, `error`, `requestId`). Node servislerinin (`services/*`) ortak bir hata formati yoktur.

Oneri: Node HTTP servisleri de ayni alanlarla donsun, `requestId` yerine gelen `X-Correlation-Id` degeri yazilsin:

```json
{
  "timestamp": "2026-12-01T10:00:00Z",
  "path": "/sohbet",
  "status": 404,
  "error": "Not Found",
  "requestId": "<X-Correlation-Id>"
}
```

Bu bir oneridir; kabul edilirse `gateway-openapi.yaml` ile birlikte kontrat olarak guncellenmelidir.

## 7) ONERI - ekip onayi bekliyor: Log

- Her log satirinda `X-Correlation-Id`, servis adi ve seviye bulunsun.
- Node servislerinde tek satir JSON log (`console.log(JSON.stringify({...}))`).
- Parola, JWT ve kisisel saglik verisi loglanmasin.

Bu bir oneridir; ekip karari verilene kadar zorunlu degildir.
