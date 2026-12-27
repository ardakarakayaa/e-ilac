# Gelistirme Ortami Kurulumu

Bu rehber yerel gelistirme ortamini ayaga kaldirir. Mimari icin `docs/README_ARCHITECTURE.md`, kurallar icin `CONTRIBUTING.md` dosyalarina bakin.

## 1) Gereksinimler

| Arac | Surum | Kaynak |
|---|---|---|
| Node.js | 22 veya uzeri | `package.json` (`engines.node`) |
| Java (JDK) | 17 | `gateway/pom.xml` (`java.version`) |
| Maven | Gerekmez, `gateway/mvnw` kullanilir | `gateway/.mvn/wrapper/maven-wrapper.properties` |
| MS SQL Server | 2022 veya 2025 (yerel veya Docker); ikisiyle de `db:kur` ve `db:dogrula` calisti | `docker-compose.yml` |
| `sqlcmd` | PATH uzerinde olmali. Yoksa Windows'ta: `winget install Microsoft.Sqlcmd` (kurduktan sonra terminali yeniden acin) | `scripts/db-kur.mjs` |
| Docker | Yalniz yerel SQL Server yoksa | `docker-compose.yml` |
| Python 3 + ODBC Driver 17/18 | TİTCK `sgk_ilac.xlsx` aktarımı için | `scripts/requirements-titck.txt` |

## 2) .env Olusturma

```bash
cp .env.example .env
```

`.env` git'e girmez (`.gitignore`). Gizli degerleri repoya yazmayin.

| Degisken | Anlami |
|---|---|
| `MSSQL_SERVER` | `db:kur` icin sunucu. Named instance: `localhost\MSSQLSERVER01`, varsayilan instance: `localhost`, Docker: `localhost,1433` |
| `MSSQL_DATABASE` | Veritabani adi (`EIlacDB`) |
| `MSSQL_USER` / `MSSQL_PASSWORD` | Bos ise `db:kur` Windows Authentication (`-E`) kullanir. Docker/SQL login icin doldurun |
| `MSSQL_APP_PASSWORD` | Doluysa `db:kur` uygulama login'ini (`eilac_app`) bu parola ile olusturur. Mixed Mode gerektirir |
| `MSSQL_JDBC_URL` / `MSSQL_JDBC_USER` / `MSSQL_JDBC_PASSWORD` | Gateway'in JDBC baglantisi (yalniz `/api/auth/giris`). SQL login `eilac_app` kullanir |
| `JWT_SECRET` | HS256 imza anahtari, en az 32 karakter. Tum servisler ayni degeri kullanir |
| `JWT_SURE_DAKIKA` | Token omru (dakika) |
| `GATEWAY_PORT` | Gateway portu |
| `CORS_IZINLI_ORIGINLER` | Virgülle ayrılmış köken listesi. Varsayılan: `http://localhost:5173` (Vite), `capacitor://localhost` (iOS), `https://localhost` ve `http://localhost` (Android Capacitor). Telefondan tarayıcıyla LAN üzerinden Vite açılıyorsa `http://192.168.x.x:5173` ekleyin. Gateway yeniden başlayınca geçerli olur. |
| `RATE_LIMIT_DAKIKA_BASINA` | Istemci basina dakikalik istek siniri |
| `DOZ_GRPC_ADRES`, `PROSPEKTUS_URL`, `ILACRADAR_URL`, `OPENFDA_URL` | Gateway'in servis adresleri (`registry/hizmetler.json` ile ayni) |
| `DOZ_GRPC_PORT`, `PROSPEKTUS_PORT`, `RADAR_PORT`, `TAKIP_PORT` | Servislerin dinledigi portlar |
| `DOZ_HOST` | Doz gRPC dinleme adresi (varsayilan `127.0.0.1`). Disari acmak icin ornek: `0.0.0.0` |
| `TAKIP_URL`, `YAKIN_URL`, `ASI_URL`, `ILAC_TANIMA_URL` | Gateway'in takip, yakin, asi ve ilac tanima servisi adresleri |
| `YAKIN_PORT`, `ASI_PORT`, `ILAC_TANIMA_PORT` | Yeni servislerin portlari (4005, 4006, 4007) |
| `ASI_ZAMANLAYICI_DK` | Asi hatirlatma turu araligi (dakika, varsayilan 360) |
| `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `ILAC_TANIMA_AI_MODEL`, `ILAC_TANIMA_AI_ZAMAN_ASIMI_MS` | Fotograftan ilac tanima ve AI prospektus ozeti. Anahtar yalniz sunucunun `.env` dosyasinda durur; APK veya tarayici kullanicisi anahtar girmez. Gemini anahtari varsa ucretsiz Flash kullanilir. Anahtar bossa barkod/karekod calisir, ozet kayitli prospektus alanlarindan uretilir |
| `DOZ_ZAMANLAYICI_SN`, `DOZ_HATIRLATMA_ONCE_DK`, `DOZ_TOLERANS_DK`, `DOZ_UYARI_ARALIGI_DK`, `DOZ_MAX_UYARI` | Akilli doz hatirlatici ayarlari (bkz. `services/doz/README.md`) |
| `TAKIP_ZAMANLAYICI_DK` | Rapor/kontrol bildirim turu araligi (dakika) |
| `TAKIP_KPI_YENILEME_SAAT`, `TAKIP_KPI_GUN` | KPI veri ambari (ETL) yenileme araligi (saat; 0 = kapali) ve her yenilemede yuklenen gun sayisi |

Varsayilan instance kullaniyorsaniz (`.env.example` named instance `MSSQLSERVER01` varsayar):
- `MSSQL_SERVER=localhost` yazin.
- `MSSQL_JDBC_URL` icinden `instanceName=...;` kismini kaldirin: `jdbc:sqlserver://localhost;databaseName=EIlacDB;encrypt=true;trustServerCertificate=true`.

Gateway, `.env` dosyasini `gateway/` klasorunden `../.env` olarak okur; bu yuzden komutlari `gateway/` icinden calistirin.

## 3) Veritabani

Yerel SQL Server varsa dogrudan `.env` icindeki `MSSQL_SERVER` ayarlanir. Yoksa Docker ile:

```bash
docker compose up -d mssql
# .env: MSSQL_SERVER=localhost,1433  MSSQL_USER=sa  MSSQL_PASSWORD=<MSSQL_SA_PASSWORD>
```

Varsayilan SA parolasi `docker-compose.yml` icinde tanimlidir; kendi parolanizi `MSSQL_SA_PASSWORD` ortam degiskeniyle verebilirsiniz.

#### Yerel SQL Server'da TCP/IP'yi acma

Yerel kurulumda TCP/IP protokolu varsayilan olarak **kapali** olabilir (yalniz Shared Memory acik). `sqlcmd` buna ragmen calisir, ama **IlacRadar'in Node surucusu (`mssql`/tedious) ve gateway'in JDBC baglantisi TCP ister**; kapaliysa `localhost:1433` baglanti reddeder. Acmak icin (yonetici hakki gerekir):

1. SQL Server Configuration Manager'i acin: `SQLServerManager17.msc` (SQL Server 2025; 2022 icin `SQLServerManager16.msc`). Windows Baslat'ta "SQL Server Configuration Manager" diye de aranabilir.
2. **SQL Server Network Configuration > Protocols for MSSQLSERVER** (named instance ise `Protocols for <instance>`) altinda **TCP/IP**'ye sag tiklayip **Enable** yapin.
3. **TCP/IP > Properties > IP Addresses** sekmesinde en alttaki **IPAll** bolumunde **TCP Port = `1433`** yazin, **TCP Dynamic Ports** alanini **bos** birakin.
4. **SQL Server Services** altinda **SQL Server (MSSQLSERVER)** servisine sag tiklayip **Restart** deyin (ayar yeniden baslatmadan sonra gecerli olur).
5. Kontrol (PowerShell): `Test-NetConnection localhost -Port 1433`; `TcpTestSucceeded : True` donmeli.

`.env` icinde `MSSQL_SERVER=localhost` (varsayilan instance) TCP uzerinden de calisir; farkli port icin `localhost,<port>`.

Kurulum ve dogrulama:

```bash
npm run db:kur        # database/00..08 + 10 + 11 + 13 + 14 + 15 + 16 + 18 + 19 + 21 + 22 + 23 (vital yenileme) + 24 (5. ambar boyutu) + 25 (OLAP/SSAS) + 26 (doktor hasta kaydı ve ayırtma) + 27 (üretilmiş prospektüs özeti) + 28 (TİTCK KÜB/KT indeksi) + 29 (ilaç kaydını listeden kaldırma) + ER diyagrami geri yukleme + (MSSQL_APP_PASSWORD doluysa) 90 + 09, 12, 17 ve 20 dogrulama
npm run db:guncelle   # mevcut EIlacDB'yi silmeden 10, 11, 13, 14, 15, 16, 18, 19, 21, 22, 23, 24, 25, 26, 27, 28 ve 29 scriptlerini uygular; TITCK ilac katalogu ve ER diyagrami korunur
npm run db:dogrula    # yalniz 09_dogrulama.sql, 12_dogrulama_doz_takip.sql, 17_dogrulama_yakin_asi.sql ve 20_dogrulama_vital_kpi.sql
```

`npm run db:kur`, `00_veritabani.sql` nedeniyle mevcut `EIlacDB` veritabanini silip yeniden olusturur. Daha once aktarilmis TITCK listesini korumak icin guncellemede `npm run db:guncelle` kullanin.

`db:kur` örnek veride 6 ilaç ve 3 kısa `dbo.Prospektus` satırı bırakır. Gerçek katalog için `scripts/sgk_ilac.xlsx` gerekir (repoda durur):

```bash
pip install -r scripts/requirements-titck.txt
npm run db:ilac-aktar
```

xlsx yalnız `dbo.Ilac` kataloğunu doldurur. KÜB/KT için `npm run db:guncelle` ve `npm run db:kubkt-indeks` çalışır; ilaç ilk açılınca o ürünün KT PDF’si alınır. Ayrıntı: `docs/TITCK_ILAC_AKTARIM.md`.

## 4) Gateway'i Calistirma

```bash
cd gateway
./mvnw spring-boot:run      # Linux / macOS
mvnw.cmd spring-boot:run    # Windows
```

Kokten kisayol (yalniz Windows, cunku script `mvnw` yazar): `npm run gateway:calistir`, `npm run gateway:test`. Linux/macOS'ta yukaridaki komutu kullanin.

MSSQL ayaktayken tum yigin (Node servisleri, gateway, Vite) kokten tek komutla da baslar; Windows uyumludur:

```bash
npm run yigin
```

Windows'ta tek tik: kokteki `calistir.bat` dosyasina cift tiklayin. Once `scripts/yigin-kontrol.mjs` `.env`, `node_modules`, `EIlacDB` ve TİTCK katalogunu denetler; katalog demo boyuttaysa ve xlsx varsa aktarimi dener. Yigin kapaliysa baslatir ve tarayicida `http://localhost:5173` acar; zaten aciksa yalnizca tarayiciyi acar. Yarim kalmis e-ilac surecleri varsa once onlari kapatir. Bu makinede gateway `8090` uzerinden calisir; `calistir.bat` `GATEWAY_PORT=8090` verir. Dagitik IlacRadar, SSIS ve SSAS bu betikte calismaz.

`npm run yigin` kok `.env` okur, `GATEWAY_PORT` (varsayilan 8080) uzerinden `/api/health` UP olana kadar bekler. 8080 doluysa `.env` icine `GATEWAY_PORT=8090` yazin ve `frontend/.env.local` icine `GATEWAY_ADRES=http://localhost:8090` ekleyin. `.env` yoksa gateway JWT/MSSQL ayarlarini bulamaz. Arayuzde API adresi elle girilmez. Portlardan biri doluysa komut durur; once eski surecleri kapatin. Ctrl+C yigini kapatir.

Kontrol: `GET http://localhost:8080/api/health` (herkese acik). Testler: `cd gateway && ./mvnw test`.

Sunum icin Postman koleksiyonu: `docs/postman/e-ilac-sunum.postman_collection.json`. Gateway 8090'da ayaktayken koleksiyonu calistirin (`npx newman@6.2.1 run docs/postman/e-ilac-sunum.postman_collection.json`). Istekler: giris, SOAP `StokSorgula`, REST `/api/doz` (gRPC koprusu), OpenFDA. Python test gocu yoktur.

## 5) Servis Portlari

| Servis | Port | Baslatma |
|---|---|---|
| Gateway (Spring Boot) | 8080 (`GATEWAY_PORT`; 8080 doluysa baska port verilebilir, ornegin `8090`) | `cd gateway && ./mvnw spring-boot:run` |
| Doz (gRPC) | 50051 (`DOZ_GRPC_PORT`) | `cd services/doz && npm start` |
| Prospektus (HTTP) | 4002 (`PROSPEKTUS_PORT`) | `cd services/prospektus && npm start` |
| IlacRadar (SOAP ve REST) | 4003 (`RADAR_PORT`) | `cd services/ilac-radar && npm start` |
| IlacRadar eczane kayit defteri | 4100 (`KAYIT_PORT`) | Dagitik calistirmada `cd services/ilac-radar && npm run dagitik` |
| IlacRadar eczane stok servisleri | 4101-4109 (`ECZANE_PORT`) | `npm run dagitik`: ECZ-34-001 4101, ECZ-06-001 4102, ECZ-35-001 4103, Manisa ECZ-45-001..006 4104-4109 |
| Takip (HTTP) | 4004 (`TAKIP_PORT`) | `cd services/takip && npm start` |
| Yakin (HTTP) | 4005 (`YAKIN_PORT`) | `cd services/yakin && npm start` |
| Asi (HTTP) | 4006 (`ASI_PORT`) | `cd services/asi && npm start` |
| Ilac tanima (HTTP) | 4007 (`ILAC_TANIMA_PORT`) | `cd services/ilac-tanima && npm start`. Asıl kamera yolu: Vue İlaç ekranındaki tarayıcı (`http://localhost:5173/#/ilac`). Yedek sayfa: `http://localhost:8080/api/ilac-tanima/kamera` |
| Frontend (Vite) | 5173 (Vite varsayilani, `CORS_IZINLI_ORIGINLER` ile ayni) | `cd frontend && npm install && npm run dev` — gateway 8080 disindaysa `frontend/.env.local` icine `GATEWAY_ADRES=http://localhost:8090`. Bu dosya yoksa proxy 8080'e gider; arayuzde adres elle girilmez |
| Native Android | Capacitor kabuğu | Kaynak: `frontend/android/`. Derlemede `VITE_API_ADRES` gerekir: emülatör `http://10.0.2.2:8090`, telefon `http://<LAN-IP>:8090`. Adres APK icine gomulur, telefonda elle degistirilmez. Debug APK: `frontend/android` içinde `gradlew.bat assembleDebug`; teslim kopyası `teslim/`. iOS klasörü Windows’ta üretilemez. Ayrıntı: `frontend/README.md`. |

Not: `services/ilac-radar` `.env` dosyasini okumaz (dotenv kullanmaz); `RADAR_PORT` degerini ortam degiskeni olarak verin. IlacRadar varsayilan olarak yalniz `127.0.0.1` uzerinde dinler; baska bir adreste dinletmek icin `RADAR_HOST` verilir. Doz servisi de varsayilan `127.0.0.1` dinler; baska adres icin `DOZ_HOST` verilir.

`npm start` yerel stok verisini (`data/stoklar.json`) kullanir. Dagitik stok sorgusu icin `npm run dagitik`, kayit defterini (4100), dokuz eczane stok servisini (4101-4109; 4104-4109 Manisa `ECZ-45-001..006`) ve IlacRadar'i (4003, `RADAR_STOK_KAYNAGI=uzak`) birlikte baslatir. Bu komut da veritabanina baglanir. Gateway adresi degismez: `ILACRADAR_URL=http://127.0.0.1:4003`. Ayrintilar: `docs/ILACRADAR.md` bolum 7. Node servislerinin bagimliliklari icin ilgili klasorde once `npm install` gerekir. Calisan API giris noktasi `gateway/` altindaki Spring Boot uygulamasidir.

## 6) Eski PostgreSQL Blogu (GECICI)

`.env.example` icindeki `DATABASE_URL` ve `PG*` degiskenleri eski PostgreSQL denemesinden kalmadir. `services/prospektus`, `services/doz` ve `services/takip` MS SQL kullanir (uygulama login'i `eilac_app`; IlacRadar ile ayni `MSSQL_*` degiskenleri ve kok `.env`). Eski Postgres konteyneri gerekirse:

```bash
docker compose --profile legacy-postgres up -d postgres
```

Yeni kod MS SQL uzerine yazilir; PostgreSQL'e bagimlilik eklemeyin.

## 7) Sik Hatalar

- **Named instance baglanamiyor:** `.env` icinde `MSSQL_SERVER=localhost\MSSQLSERVER01` olmali. Instance varsayilan ise `localhost` yazin. SQL Server Browser servisi calismiyorsa named instance cozumlenmeyebilir.
- **JDBC named instance:** `MSSQL_JDBC_URL` icindeki `instanceName=` degeri sunucunuzla ayni olmali; varsayilan instance'ta bu kismi kaldirin.
- **Windows Authentication / SQL login:** `MSSQL_USER` bos ise `sqlcmd -E` (Windows hesabi) kullanilir. Docker veya SQL login icin `MSSQL_USER` ve `MSSQL_PASSWORD` doldurun.
- **`localhost:1433` baglanti reddedildi / `ECONNREFUSED` / `Veritabanina baglanilamadi` (IlacRadar `/saglik` 503, `VERITABANI_YOK`):** SQL Server'da TCP/IP kapalidir veya 1433'te dinlemiyordur. `sqlcmd` (Shared Memory) calisiyor olabilir, bu bir kanit degildir. Bolum 3'teki "TCP/IP'yi acma" adimlarini uygulayin ve `Test-NetConnection localhost -Port 1433` ile dogrulayin. Ayar yapildiysa servisin yeniden baslatildigindan ve dogru instance'in (`MSSQLSERVER`) ayarlandigindan emin olun. Gateway JDBC ve Node servisleri de ayni nedenle baglanamaz.
- **`eilac_app` login olusmuyor / giris yapilamiyor:** SQL Server "Mixed Mode" (SQL Server and Windows Authentication) acik olmali; degistirdikten sonra servisi yeniden baslatin. `MSSQL_APP_PASSWORD` dolu degilse login olusturulmaz.
- **`sqlcmd calistirilamadi`:** SQL Server komut satiri araclarini kurun ve PATH'e ekleyin (`winget install Microsoft.Sqlcmd`).
- **Konsolda Turkce karakterler `�` gorunuyor** (ornegin `db:dogrula` ciktisinda `�stanbul`): Windows konsolunun kod sayfasi kaynaklidir, veri bozuk degildir. `db:kur` ciktisi ve veritabani icindeki veri dogrudur.
- **Port cakismasi:** 8080, 4002, 4003, 4004, 4005, 4006, 4007, 4100, 4101, 4102, 4103, 4104, 4105, 4106, 4107, 4108, 4109, 50051, 1433 baska uygulamada olabilir. `.env` icindeki ilgili port degiskenini degistirin; servis adresi degiskenlerini de (`PROSPEKTUS_URL` vb.) birlikte guncelleyin. Port degisirse `registry/hizmetler.json` ile uyum icin ekibe haber verin. Docker icin PostgreSQL 5433, SQL Server 1433 kullanir.
- **Gateway `JWT_SECRET en az 32 byte olmalidir` ile aciliyor:** `.env` olusturulmamis veya `JWT_SECRET` kisa.
- **`./mvnw: Permission denied` (Linux/macOS):** `chmod +x gateway/mvnw`.
- **Barkod katalogda yok:** TİTCK listesi aktarılmamıştır. `scripts/sgk_ilac.xlsx` koyup `npm run db:ilac-aktar` çalıştırın.
- **Fotoğraftan tanıma `AI_KAPALI`:** `.env` içinde `GEMINI_API_KEY` boştur.
- **Prospektüs özeti yok:** TİTCK eşleşmesi kurulamadı veya PDF metni çıkmadı. İndeks için `npm run db:kubkt-indeks`. ADMIN yüklemesi ve OpenFDA yedek yoldur.
