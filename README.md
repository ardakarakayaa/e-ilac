# e-İlaç

e-İlaç, 6 katmanlı SOA yaklaşımıyla geliştirilen dijital ilaç takip ve sağlık platformudur.

Şimdilik yerel makinede çalışır. Web arayüzü `http://localhost:5173` üzerindedir. Telefon uygulaması aynı Wi-Fi üzerinden bilgisayarın LAN adresindeki gateway’e (`http://192.168.x.x:8090`) bağlanır. Genel internet yayını yoktur.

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
| `ssis/` | VTYS SSIS paketleri ve `EIlacSSIS.dtproj` |
| `ssas/` | VTYS SSAS Visual Studio çözümü (`EIlacOLAP.sln`) |
| `proto/` | gRPC kontratları |
| `registry/` | Servis kaydı |
| `docs/` | Mimari, kurulum ve kontratlar |

## İlk kurulum

1. Node.js 22+, JDK 17, MS SQL Server, `sqlcmd` gerekir. TİTCK aktarımı için ayrıca Python 3, `openpyxl`, `pyodbc` ve ODBC Driver 17/18 gerekir. Ayrıntı: `docs/KURULUM.md`.
2. Kökteki `.env.example` dosyasını `.env` olarak kopyalayın. `.env` yoksa servisler ve gateway ayağa kalkmaz.
3. `.env` içine SQL bağlantısını yazın. Fotoğraftan tanıma ve AI prospektüs özeti için `GEMINI_API_KEY` (veya yedek `ANTHROPIC_API_KEY`) gerekir. Anahtar yalnız sunucudaki `.env` dosyasında durur; tarayıcı veya APK anahtar istemez. Anahtar boşsa barkod ve karekod çalışır.
4. Bu makinede Tomcat 8080'i tuttuğu için gateway `8090` kullanır. `.env` içinde `GATEWAY_PORT=8090` yazın. Vite proxy'si için `frontend/.env.local`:

```
GATEWAY_ADRES=http://localhost:8090
```

`frontend/.env.local` yoksa tarayıcı `/api` isteklerini `http://localhost:8080` adresine yollar. `calistir.bat` gateway’i `8090` yapar; `.env.local` yoksa kontrol betiği bu dosyayı `8090` ile oluşturur. Uygulama içinde API adresini elle girecek bir alan yoktur.

5. SQL Server’da TCP/IP açık olmalıdır (`sqlcmd` Shared Memory ile çalışsa bile Node ve JDBC TCP ister). Mixed Mode açık olmalı; `MSSQL_APP_PASSWORD` doluysa `db:kur` uygulama login’i `eilac_app` oluşturur.
6. Veritabanını kurun. `npm run db:kur` mevcut `EIlacDB`’yi siler. Sonraki şema güncellemesi: `npm run db:guncelle`.

```bash
npm run db:kur
```

7. TİTCK SKRS e-reçete listesini (`scripts/sgk_ilac.xlsx`) aktarın. Dosya repodadır. `db:kur` yalnız 6 demo ilaç bırakır; gerçek barkod araması için bu adım gerekir. xlsx ilaç kataloğunu (`dbo.Ilac`) doldurur; prospektüs metnini doldurmaz.

```bash
pip install -r scripts/requirements-titck.txt
npm run db:ilac-aktar
```

8. Windows güvenlik duvarında gateway portunu (`8090`) LAN için açın. Telefon APK’sı bu porta bağlanır.

Demo hesaplar (şifre `Demo123!`): `ayse@eilac.local`, `mehmet@eilac.local`, `elif@eilac.local`, `dr.can@eilac.local`, `admin@eilac.local`, `eczaci@eilac.local`.

## Günlük çalıştırma

MSSQL açıkken Windows’ta kökteki `calistir.bat` dosyasına çift tıklayın. Betik `.env`, bağımlılık ve `EIlacDB` kontrolünü yapar, eksik `node_modules` varsa `npm ci` çalıştırır, katalog hâlâ demo boyuttaysa ve xlsx yerindeyse TİTCK aktarımını dener, gateway’i `8090` yapar, yığını başlatır ve `http://localhost:5173` açar.

Elle:

```bash
npm run yigin
```

`npm run yigin` kök `.env` içindeki `GATEWAY_PORT` değerini kullanır; boşsa `8080`'dir. `calistir.bat` bu değeri `8090` olarak ezer.

`calistir.bat` / `npm run yigin` şunları başlatır: doz gRPC, prospektüs, İlaçRadar (yerel `stoklar.json`), takip, yakın, aşı, ilaç tanıma, gateway, Vite. Doz, aşı, takip bildirimi ve KPI ETL zamanlayıcıları servislerle birlikte çalışır.

Ayrı kalan işler:

- Dağıtık İlaçRadar (kayıt defteri `4100`, eczane SOAP stok servisleri `4101–4109`): `cd services/ilac-radar && npm run dagitik`. Günlük yığın yerel örnek stok kullanır.
- SSIS paketleri ve SSAS küp kurulumu aşağıdaki VTYS bölümündedir. Küp bir kez kurulduktan sonra Raporlar ekranı onu okur.
- `db:kur`, TİTCK aktarımı (katalog zaten doluysa), APK derleme.

Harita karoları, konumdan il çözümü, OpenFDA ve Gemini için internet gerekir. Telefonda kamera için APK kullanın; `http://192.168.x.x:5173` güvenli bağlam sayılmadığı için tarayıcı kamerası çoğu telefonda açılmaz.

## Prospektüs tabloları

| Tablo | Nasıl dolar |
|---|---|
| `dbo.Ilac` | `08_ornek_veri.sql` demo kayıtları + `npm run db:ilac-aktar` (`sgk_ilac.xlsx`) |
| `dbo.Prospektus` | Kurulumda 3 demo özet satırı (`Kaynak` varsayılanı `TİTCK KÜB/KT` yazar; bunlar tam KT metni değildir). Sonradan bir ilaç için özet üretilirse ve satır yoksa servis `Üretilmiş özet` kaydı ekler. Resmi satırın üzerine yazılmaz. |
| `dbo.KubKtKaynak` | `npm run db:kubkt-indeks` TİTCK KÜB/KT listesinin ad, firma, tarih ve PDF adreslerini yazar. PDF’lerin kendisi indirilmez. |
| `dbo.ProspektusBelge` | İlaç ilk kez açılınca eşleşen KT PDF’si alınır, metin buraya yazılır. Aynı belge sonraki açılışlarda yeniden indirilmez. ADMIN yüklemesi yedek yoldur. |
| `dbo.ProspektusOzet` | İlk AI özetinden sonra önbellek olarak dolar. |

Özet kaynağı sırası: `ProspektusBelge` (yoksa TİTCK’dan o ilacın KT’si) → `Prospektus` → OpenFDA. Kaynak yoksa metin uydurulmaz.

## VTYS

```bash
npm run ssis:calistir
npm run ssas:kur
```

SSAS varsayılanı Tabular ise bir kez yönetici olarak `scripts/vtys/SsasModMultidimensional.ps1` çalıştırın. Betikler SQL sunucusunu kök `.env` içindeki `MSSQL_SERVER` değerinden okur. `ssis:calistir` paketleri o makinenin klasörüne göre üretir. Visual Studio için önce `npm run ssis:uret`. Küp: `EIlacOLAP` / `EIlac`. Visual Studio projesi `ssas/EIlacOLAP.sln`. ADMIN veya DOKTOR ile Raporlar ekranındaki **SSAS küpü** kartı `/api/raporlar/olap` ucunu okur. Ayrıntı: `docs/VTYS.md`.

## Mobil

Native kabukta Vite proxy yoktur. APK derlenirken `VITE_API_ADRES` gömülür; adres yoksa telefon `/api` çağrısını kendi içine yapar ve sunucuya bağlanamaz. Elle adres girişi yoktur, paket yeniden üretilir.

- Emülatör: `http://10.0.2.2:8090` → `teslim/e-ilac-emulator-debug.apk`
- Telefon (aynı Wi-Fi): `http://192.168.x.x:8090` → `teslim/e-ilac-telefon-debug.apk`

Bu makinedeki telefon paketine gömülü adres derleme anındaki LAN IP’sidir. IP değişince APK yeniden üretilir. Gateway `0.0.0.0` dinler. Ayrıntı: `frontend/README.md`.

## Dokümantasyon

- Mimari: `docs/README_ARCHITECTURE.md`
- Kurulum: `docs/KURULUM.md`
- TİTCK aktarımı: `docs/TITCK_ILAC_AKTARIM.md`
- Kontratlar: `docs/kontratlar/SERVIS_KONTRATLARI.md`
- VTYS: `docs/VTYS.md`
- Servis rehberi: `docs/SERVIS_REHBERI.md`
- Geliştirme kuralları: `CONTRIBUTING.md`
- GitHub: https://github.com/ardakarakayaa/e-ilac
- Trello: https://trello.com/b/tsU56zwH
