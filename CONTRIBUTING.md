# Calisma Kurallari

## Dallar ve PR
- `main` korumalidir; dogrudan push yerine PR akisi kullanilir.
- Dal adlandirmasi: `<alan>/<kisa-konu>` (ornek: `gateway/jwt-claim-update`).
- Diger modulleri etkileyen degisikliklerde ilgili modul sorumlusu onayi zorunludur.

## Commit Mesaji
`<tur>(<kapsam>): <ozet>`

Turler: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`.

## Contract-First Kurali
1. Servisler arasi degisiklik once kontrat dosyalarina uygulanir:
   - gRPC: `proto/*.proto`
   - SOAP: `services/ilac-radar/wsdl/*.wsdl`
   - REST: `docs/kontratlar/gateway-openapi.yaml`
2. Kontrat guncellendikten sonra kod ve route degisiklikleri uygulanir.
3. `registry/hizmetler.json` ve `gateway/src/main/resources/application.yml` birlikte guncellenir.

## Veritabani ve Guvenlik
- MSSQL scriptleri `database/` altinda numarali sirada tutulur.
- Is kurallari tabloya dagitilmak yerine SP/UDF/View uzerinden yonetilir.
- Hassas bilgiler `.env` disinda tutulur; gizli degerler repoya yazilmaz.

## Test
- Gateway: `cd gateway && ./mvnw test`
- Veritabani dogrulama: `npm run db:dogrula`
