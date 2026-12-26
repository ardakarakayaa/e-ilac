# e-İlaç

e-İlaç, 6 katmanlı SOA yaklaşımıyla geliştirilen dijital ilaç takip ve sağlık platformudur.

## Katmanlar ve modüller

| Klasör | İçerik |
|---|---|
| `frontend/` | Web istemci (Vue.js + Tailwind). Mobil uygulama aynı Gateway REST API'sini kullanır |
| `gateway/` | Java Spring Boot API Gateway (JWT, route, rate limit, REST→gRPC, `/api/health`) |
| `services/doz/` | Akıllı doz hatırlatıcı ve geç doz kaydırma (gRPC) |
| `services/prospektus/` | Prospektüs servisi (HTTP/JSON) |
| `services/takip/` | Raporlu ilaç, doktor takibi, vital ölçüm, KPI ve SSAS küp özeti (HTTP/JSON) |
| `services/yakin/` | Yaşlı yakını onay ve yetki matrisi (HTTP/JSON) |
| `services/asi/` | Çocuk aşı takvimi (2026) ve ebeveyn takibi (HTTP/JSON) |
| `services/ilac-tanima/` | İlaç tanıma (barkod / karekod / kamera) ve AI prospektüs özeti (HTTP/JSON) |
| `services/ilac-radar/` | İlaçRadar SOAP/WSDL servisi |
| `database/` | MS SQL Server şema, indeks, view, SP, UDF, güvenlik, ETL/OLAP |
| `ssis/` | VTYS SSIS paketleri |
| `proto/` | gRPC kontratları |
| `registry/` | Servis kaydı |
| `docs/` | Mimari, kurulum ve kontratlar |

## Hızlı başlangıç

1. Kökteki `.env.example` dosyasını `.env` olarak kopyalayın. `.env` yoksa servisler ve gateway ayağa kalkmaz; JWT, MSSQL ve Gemini ayarları buradan okunur.
2. Bu makinede Tomcat 8080'i tuttuğu için gateway `8090` kullanır. `.env` içinde `GATEWAY_PORT=8090` yazın. Vite proxy'si için `frontend/.env.local`:

```
GATEWAY_ADRES=http://localhost:8090
```

`frontend/.env.local` yoksa tarayıcı `/api` isteklerini `http://localhost:8080` adresine yollar. Uygulama içinde API adresini elle girecek bir alan yoktur.

3. MSSQL açıkken Windows'ta kökteki `calistir.bat` dosyasına çift tıklayın. Betik gateway'i `8090` yapar, yığını başlatır ve `http://localhost:5173` açar.

Elle:

```bash
npm run db:kur
npm run yigin
```

`npm run yigin` kök `.env` içindeki `GATEWAY_PORT` değerini kullanır; boşsa `8080`'dir. `calistir.bat` bu değeri `8090` olarak ezer.

Mevcut veritabanını silmeden güncellemek için `npm run db:guncelle`. Doğrulama: `npm run db:dogrula`.

## VTYS

```bash
npm run ssis:calistir
npm run ssas:kur
```

Küp: `EIlacOLAP` / `EIlac`. ADMIN veya DOKTOR ile Raporlar ekranındaki **SSAS küpü** kartı `/api/raporlar/olap` ucunu okur. Ayrıntı: `docs/VTYS.md`.

## Mobil

Native kabukta Vite proxy yoktur. APK derlenirken `VITE_API_ADRES` gömülür; adres yoksa telefon `/api` çağrısını kendi içine yapar ve sunucuya bağlanamaz. Elle adres girişi yoktur, paket yeniden üretilir.

- Emülatör: `http://10.0.2.2:8090` → `teslim/e-ilac-emulator-debug.apk`
- Telefon (aynı Wi-Fi): `http://192.168.x.x:8090` → `teslim/e-ilac-telefon-debug.apk`

Ayrıntı: `frontend/README.md`.

## Dokümantasyon

- Mimari: `docs/README_ARCHITECTURE.md`
- Kurulum: `docs/KURULUM.md`
- TİTCK aktarımı: `docs/TITCK_ILAC_AKTARIM.md`
- Kontratlar: `docs/kontratlar/SERVIS_KONTRATLARI.md`
- VTYS: `docs/VTYS.md`
- Servis rehberi: `docs/SERVIS_REHBERI.md`
- Geliştirme kuralları: `CONTRIBUTING.md`
