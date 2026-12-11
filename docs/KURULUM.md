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
| `CORS_IZINLI_ORIGINLER` | Frontend adresi (varsayilan `http://localhost:5173`) |
| `RATE_LIMIT_DAKIKA_BASINA` | Istemci basina dakikalik istek siniri |
| `DOZ_GRPC_ADRES`, `PROSPEKTUS_URL`, `ILACRADAR_URL`, `OPENFDA_URL` | Gateway'in servis adresleri (`registry/hizmetler.json` ile ayni) |
| `DOZ_GRPC_PORT`, `PROSPEKTUS_PORT`, `RADAR_PORT` | Servislerin dinledigi portlar |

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

Kurulum ve dogrulama:

```bash
npm run db:kur        # database/00..08 + 10 (10_titck_ilac_katalogu.sql) + (MSSQL_APP_PASSWORD doluysa) 90 + 09 dogrulama
npm run db:dogrula    # yalniz 09_dogrulama.sql
```

## 4) Gateway'i Calistirma

```bash
cd gateway
./mvnw spring-boot:run      # Linux / macOS
mvnw.cmd spring-boot:run    # Windows
```

Kokten kisayol (yalniz Windows, cunku script `mvnw` yazar): `npm run gateway:calistir`, `npm run gateway:test`. Linux/macOS'ta yukaridaki komutu kullanin.

Kontrol: `GET http://localhost:8080/api/health` (herkese acik). Testler: `cd gateway && ./mvnw test`.

## 5) Servis Portlari

| Servis | Port | Baslatma |
|---|---|---|
| Gateway (Spring Boot) | 8080 (`GATEWAY_PORT`) | `cd gateway && ./mvnw spring-boot:run` |
| Doz (gRPC) | 50051 (`DOZ_GRPC_PORT`) | `cd services/doz && npm start` |
| Prospektus (HTTP) | 4002 (`PROSPEKTUS_PORT`) | `cd services/prospektus && npm start` |
| IlacRadar (SOAP) | 4003 (`RADAR_PORT`) | `cd services/ilac-radar && npm start` |
| Frontend (Vite) | 5173 (Vite varsayilani, `CORS_IZINLI_ORIGINLER` ile ayni) | planned: su an yalniz `frontend/package.json` var, kaynak kod yok |

Not: `services/ilac-radar` `.env` dosyasini okumaz (dotenv kullanmaz); `RADAR_PORT` degerini ortam degiskeni olarak verin. Node servislerinin bagimliliklari icin ilgili klasorde once `npm install` gerekir. `services/gateway/` eski Node gecis artefaktidir, kullanilmaz (bkz. `docs/README_ARCHITECTURE.md`).

## 6) Eski PostgreSQL Blogu (GECICI)

`.env.example` icindeki `DATABASE_URL` ve `PG*` degiskenleri geciciridir. `services/doz`, `services/prospektus` ve `services/gateway` (eski Node) hala `pg` ile baglanir. Ilgili servis sahipleri MS SQL'e gecince blok kaldirilacaktir. Bu servisleri DB ile denemek gerekirse:

```bash
docker compose --profile legacy-postgres up -d postgres
```

Yeni kod MS SQL uzerine yazilir; PostgreSQL'e bagimlilik eklemeyin.

## 7) Sik Hatalar

- **Named instance baglanamiyor:** `.env` icinde `MSSQL_SERVER=localhost\MSSQLSERVER01` olmali. Instance varsayilan ise `localhost` yazin. SQL Server Browser servisi calismiyorsa named instance cozumlenmeyebilir.
- **JDBC named instance:** `MSSQL_JDBC_URL` icindeki `instanceName=` degeri sunucunuzla ayni olmali; varsayilan instance'ta bu kismi kaldirin.
- **Windows Authentication / SQL login:** `MSSQL_USER` bos ise `sqlcmd -E` (Windows hesabi) kullanilir. Docker veya SQL login icin `MSSQL_USER` ve `MSSQL_PASSWORD` doldurun.
- **`eilac_app` login olusmuyor / giris yapilamiyor:** SQL Server "Mixed Mode" (SQL Server and Windows Authentication) acik olmali; degistirdikten sonra servisi yeniden baslatin. `MSSQL_APP_PASSWORD` dolu degilse login olusturulmaz.
- **`sqlcmd calistirilamadi`:** SQL Server komut satiri araclarini kurun ve PATH'e ekleyin (`winget install Microsoft.Sqlcmd`).
- **Konsolda Turkce karakterler `�` gorunuyor** (ornegin `db:dogrula` ciktisinda `�stanbul`): Windows konsolunun kod sayfasi kaynaklidir, veri bozuk degildir. `db:kur` ciktisi ve veritabani icindeki veri dogrudur.
- **Port cakismasi:** 8080, 4002, 4003, 50051, 1433 baska uygulamada olabilir. `.env` icindeki ilgili port degiskenini degistirin; servis adresi degiskenlerini de (`PROSPEKTUS_URL` vb.) birlikte guncelleyin. Port degisirse `registry/hizmetler.json` ile uyum icin ekibe haber verin. Docker icin PostgreSQL 5433, SQL Server 1433 kullanir.
- **Gateway `JWT_SECRET en az 32 byte olmalidir` ile aciliyor:** `.env` olusturulmamis veya `JWT_SECRET` kisa.
- **`./mvnw: Permission denied` (Linux/macOS):** `chmod +x gateway/mvnw`.
