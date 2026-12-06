# IlacRadar Servisi

Anlik eczane stogu, ayirtma ve muadil onerisi. SOAP 1.1 (contract-first) ve on yuz icin REST sunar. Mimari ve tasarim kararlari: [docs/ILACRADAR.md](../../docs/ILACRADAR.md).

> **Durum:** Bu surumde veritabani baglantisi **yok**. Veri `data/*.json` ornek dosyalarindan okunur, ayirtmalar **gecici olarak bellekte** tutulur (surec kapaninca kaybolur). Sonraki PR'da yalniz `src/veri/depo.js` degisecek.

## Kontrat

- WSDL: [`wsdl/ilacradar.wsdl`](wsdl/ilacradar.wsdl) (calisan servis: `GET /wsdl`). Kod bu kontrata uyar, once kontrat degisir.
- Islemler: `StokSorgula`, `Ayirt`, `MuadilOner`. Hatalar `soap:Fault` olarak doner; `detail` icinde `IlacRadarHata{kod, mesaj}`.
- Hata kodlari: `GECERSIZ_ISTEK`, `GECERSIZ_BARKOD`, `ILAC_BULUNAMADI`, `ECZANE_BULUNAMADI`, `STOK_YOK`, `SUNUCU_HATASI`.

## Calistirma

Bash (Claude Code):

```bash
RADAR_PORT=4003 node services/ilac-radar/src/index.js
```

PowerShell:

```powershell
$env:RADAR_PORT=4003; node services/ilac-radar/src/index.js
```

`RADAR_PORT` verilmezse 4003. Ek paket gerekmez (Node 22+).

Test: `cd services/ilac-radar && npm test` (node:test).

## Uclar

| Uc | Aciklama |
|---|---|
| `GET /wsdl` | WSDL kontrati |
| `GET /saglik` | Saglik ucu (`{"durum":"hazir"}`) |
| `POST /soap` | SOAP 1.1 uc noktasi |
| `GET /stok?barkod=&il=[&enlem=&boylam=]` | StokSorgula (REST) |
| `POST /ayirt` | Ayirt (REST, JSON govde) |
| `GET /muadil?barkod=&il=[&enlem=&boylam=]` | MuadilOner (REST) |

Gateway uzerinden: `/api/ilacradar/<uc>` (ornek `/api/ilacradar/stok`). `wsdl` ve `saglik` disindaki uclar gateway'de JWT ister.

`X-Correlation-Id` basligi okunur ve yanita yazilir (yoksa uretilir). SOAP ve REST ayni is katmanini (`src/is/radar.js`) cagirir.

## Ornek SOAP istekleri

StokSorgula (`enlem`/`boylam` istege bagli; verilirse `mesafeKm` dolar):

```bash
curl -s -X POST http://127.0.0.1:4003/soap -H "Content-Type: text/xml" -H "SOAPAction: StokSorgula" -d '
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>
  <StokSorgula xmlns="http://eilac.local/ilacradar">
    <barkod>8699525095015</barkod><il>Istanbul</il><enlem>40.99</enlem><boylam>29.03</boylam>
  </StokSorgula>
</soap:Body></soap:Envelope>'
```

Yanit (ozet): `<eczaneler><eczane><eczaneKodu>ECZ-34-001</eczaneKodu><ad>Moda Eczanesi</ad>...<adet>6</adet></eczane></eczaneler>`

Ayirt (`adet` ve `hastaId` istege bagli; ayirtma `BEKLIYOR` durumunda acilir, en fazla 60 dk):

```xml
<Ayirt xmlns="http://eilac.local/ilacradar"><barkod>8699536090115</barkod><eczaneKodu>ECZ-06-001</eczaneKodu><adet>1</adet></Ayirt>
```

MuadilOner:

```xml
<MuadilOner xmlns="http://eilac.local/ilacradar"><barkod>8699514010103</barkod><il>Ankara</il></MuadilOner>
```

Hata ornegi (HTTP 500, SOAP 1.1 geregi): `<soap:Fault><faultcode>soap:Client</faultcode><faultstring>...</faultstring><detail><IlacRadarHata xmlns="http://eilac.local/ilacradar"><kod>STOK_YOK</kod>...`

## Ornek REST istekleri

```bash
curl "http://127.0.0.1:4003/stok?barkod=8699525095015&il=Istanbul"
curl "http://127.0.0.1:4003/muadil?barkod=8699514010103&il=Ankara"
curl -X POST http://127.0.0.1:4003/ayirt -H "Content-Type: application/json" \
  -d '{"barkod":"8699536090115","eczaneKodu":"ECZ-06-001","adet":1}'
```

`POST /ayirt` basarida `201` doner:

```json
{"ayirtmaKodu":"AYR-T0001","durum":"BEKLIYOR","eczaneKodu":"ECZ-06-001","barkod":"8699536090115","adet":1,
 "baslangicZamani":"2026-12-06T12:59:03Z","bitisZamani":"2026-12-06T13:59:03Z","sureDakika":60}
```

Hatalar JSON: `{"timestamp","path","status","error","kod","mesaj","requestId"}`. Esleme: `GECERSIZ_*` -> 400, `*_BULUNAMADI` -> 404, `STOK_YOK` -> 409, `SUNUCU_HATASI` -> 500, yanlis metot -> 405.

## Klasor yapisi

| Yol | Gorev |
|---|---|
| `wsdl/ilacradar.wsdl` | Kontrat |
| `src/soap/` | SOAP adaptoru (XML <-> is katmani) |
| `src/rest/` | REST adaptoru (JSON <-> is katmani) |
| `src/is/` | Is kurallari ve ortak hata turleri |
| `src/veri/depo.js` | **Tek** veri erisim modulu (gecici JSON/bellek) |
| `data/` | Ornek veri (`ilaclar`, `eczaneler`, `stoklar`), `database/08_ornek_veri.sql` ile uyumlu |
| `test/` | node:test testleri |

## Ornek veri

- Ilac ve eczane kayitlari `database/08_ornek_veri.sql` ile ayni (rakamli barkodlar, `ECZ-xx-xxx` kodlari: Istanbul, Ankara, Izmir'de birer eczane).
- `data/stoklar.json` (eczane kodu -> barkod -> adet) **ornek/uydurma** adetlerdir; SQL'de karsiligi yoktur, cunku stok verisinin sahibi eczanedir (bkz. docs/ILACRADAR.md).

## Planned (henuz yok)

Eczaci onayi (`ONAYLANDI` ve sonrasi), "gelince haber ver", karsilanmayan talep haritasi, eczane basina ayri SOAP servisi + registry/broker, veritabani baglantisi.
