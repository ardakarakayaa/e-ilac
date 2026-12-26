# IlacRadar Servisi

Anlik eczane stogu, ayirtma ve muadil onerisi. SOAP 1.1 (contract-first) ve on yuz icin REST sunar. Mimari ve tasarim kararlari: [docs/ILACRADAR.md](../../docs/ILACRADAR.md).

> **Durum:** Ilac, muadil, eczane, ayirtma ve talep verisi MS SQL Server'daki `EIlacDB`'den gelir (`src/veri/depo.js`). Eczane **stogu** veritabaninda tutulmaz: stok verisinin sahibi eczane servisidir, her eczane icin ayri bir SOAP stok servisi (`src/eczane/`) kendi stogunu sunar, kayit defterine (`src/kayit/`) yayinlanir ve IlacRadar (broker) onlari oradan bulur (`npm run dagitik`, bkz. "Dagitik calistirma" ve docs/ILACRADAR.md). Varsayilan stok kaynagi hala yerel ornek veridir (`data/stoklar.json`).

## Kontrat

- Eczane stok servisi kontrati: [`wsdl/eczane-stok.wsdl`](wsdl/eczane-stok.wsdl); kayit defteri kontrati: [`openapi/kayit-defteri.yaml`](openapi/kayit-defteri.yaml).
- WSDL: [`wsdl/ilacradar.wsdl`](wsdl/ilacradar.wsdl) (calisan servis: `GET /wsdl`). Kod bu kontrata uyar, once kontrat degisir.
- Islemler: `StokSorgula`, `Ayirt`, `MuadilOner`, `AyirtmaDurum`, `AyirtmaIptal` (hasta tarafi); `AyirtmaOnayla`, `AyirtmaReddet`, `AyirtmaTeslimEt`, `EczaneAyirtmalari`, `EczaneStokOku`, `EczaneStokGuncelle` (eczaci tarafi). Hatalar `soap:Fault` olarak doner; `detail` icinde `IlacRadarHata{kod, mesaj}`.
- Hata kodlari: `GECERSIZ_ISTEK`, `GECERSIZ_BARKOD`, `ILAC_BULUNAMADI`, `ECZANE_BULUNAMADI`, `HASTA_BULUNAMADI`, `STOK_YOK`, `AYIRTMA_BULUNAMADI`, `AYIRTMA_DURUMU_UYGUN_DEGIL`, `RECETE_KALEM_UYUMSUZ`, `VERITABANI_YOK`, `ECZANE_ERISILEMEZ`, `SUNUCU_HATASI`.

## Calistirma

Bash:

```bash
RADAR_PORT=4003 node services/ilac-radar/src/index.js
```

PowerShell:

```powershell
$env:RADAR_PORT=4003; node services/ilac-radar/src/index.js
```

`RADAR_PORT` verilmezse 4003. Servis varsayilan olarak yalniz `127.0.0.1` uzerinde dinler (gateway ayni makinede); baska bir adreste dinletmek icin `RADAR_HOST` verilir (ornek: `0.0.0.0`). Servis kimligi gateway'in ekledigi basliklardan okudugu icin dogrudan agdan erisilebilir birakilmamalidir. Node 22+; ilk kurulumda `cd services/ilac-radar && npm ci`.

### Veritabani baglantisi

Servis EIlacDB'ye **uygulama login'i** (`eilac_app`, `rol_uygulama`) ile baglanir; `sa` veya Windows kimligi kullanilmaz. Ayarlar kok `.env` dosyasindan (veya ortam degiskenlerinden; ortam oncelikli) okunur, ayni adlar `.env.example`'dadir:

| Degisken | Aciklama |
|---|---|
| `MSSQL_SERVER` | `localhost`, `host,port` veya `host\instance` |
| `MSSQL_DATABASE` | `EIlacDB` |
| `MSSQL_JDBC_USER` / `MSSQL_JDBC_PASSWORD` | `eilac_app` ve parolasi (`MSSQL_APP_PASSWORD` ile ayni) |
| `MSSQL_ENCRYPT`, `MSSQL_TRUST_CERT` | `yes`/`no` (varsayilan `yes`; yerel gelistirme sertifikasi icin) |

Surucu TCP kullanir: SQL Server'da **TCP/IP protokolu acik** olmalidir (SQL Server Configuration Manager > SQL Server Network Configuration > Protocols > TCP/IP > Enabled, sonra servisi yeniden baslatin). Veritabani yoksa `GET /saglik` 503, veritabani isteyen uclar `VERITABANI_YOK` (503) doner.

### Test

`cd services/ilac-radar && npm test` (node:test).
- `soap`, `rest`, `talep`, `kimlik`, `eczaci` testleri **veritabani gerektirmez** (`test/sahte-depo.js`, bellek ici); CI'da bunlar calisir.
- `db.test.js` gercek EIlacDB'ye baglanir; veritabani yoksa/ulasilamazsa **atlanir** (`RADAR_DB_TEST=0` ile zorla atlanir). `rol_uygulama` DELETE yetkisi olmadigi icin test verisi silinmez: ayirtmalar test sonunda `IPTAL`'e cekilir, talepler benzersiz `TestIlce-...` adiyla kalir (yalniz gelistirme veritabani icin). Kimlik testleri Mehmet'in `IlacEklemeYetkisiVarMi` bayragini gecici kapatir ve `finally` ile geri acar.
- `eczaci-db.test.js` eczaci akisini gercek DB'de dener (`dbo.fn_EczaciEczaneYetkisi` ve `dbo.EczaneCalisan` yoksa, yani `npm run db:guncelle` yapilmamissa atlanir). Her testten sonra acik ayirtmalar `IPTAL`'e cekilir; teslim testinin yazdigi `ALIM` hareketi defterden silinemez, kalem stogu ayni miktarda `IADE` ile geri alinir.

## Dagitik calistirma

Her eczane ayri bir SOAP stok servisidir; kendini kayit defterine yayinlar, IlacRadar (broker) eczaneleri oradan bulur ve SOAP ile anlik stok sorar. Mimari, hata davranisi ve registry'nin neden durumlu oldugu: docs/ILACRADAR.md bolum 7.

Hepsi birlikte (kayit defteri 4100, eczaneler 4101-4109, broker 4003; hepsi `127.0.0.1`). Eczane portlari: `ECZ-34-001` 4101, `ECZ-06-001` 4102, `ECZ-35-001` 4103, Manisa `ECZ-45-001..006` 4104-4109:

```bash
cd services/ilac-radar && npm run dagitik
```

PowerShell'de de ayni komut (`cd services/ilac-radar; npm run dagitik`). Broker veritabanina baglandigi icin `.env` ve EIlacDB gerekir. Ctrl+C hepsini kapatir.

| Degisken | Servis | Aciklama |
|---|---|---|
| `RADAR_STOK_KAYNAGI` | broker | `yerel` (varsayilan, `data/stoklar.json`) veya `uzak` (eczane servisleri) |
| `REGISTRY_URL` | broker, eczane | Kayit defteri adresi (varsayilan `http://127.0.0.1:4100`) |
| `ECZANE_ZAMAN_ASIMI_MS` | broker | Eczane/kayit defteri cagrisi zaman asimi (varsayilan 2000) |
| `KAYIT_PORT`, `KAYIT_HOST`, `KAYIT_OMUR_SN` | kayit defteri | Port (4100), dinleme adresi (127.0.0.1), kaydin canlilik omru (15 sn) |
| `ECZANE_KODU`, `ECZANE_PORT`, `ECZANE_IL`, `ECZANE_ILCE` | eczane | Zorunlu. Il/ilce `dbo.Eczane`'deki yazimla ayni olmalidir (ornek: `İstanbul`, `Kadıköy`) |
| `ECZANE_HOST`, `ECZANE_ADRES`, `CANLILIK_ARALIGI_SN`, `ECZANE_STOK_DOSYASI` | eczane | Dinleme adresi, yayinlanan SOAP adresi, canlilik araligi (5 sn), stok dosyasi |

Tek tek: `node src/kayit/index.js`, `ECZANE_KODU=ECZ-34-001 ECZANE_PORT=4101 ECZANE_IL=İstanbul ECZANE_ILCE=Kadıköy node src/eczane/index.js`, `RADAR_STOK_KAYNAGI=uzak node src/index.js` (PowerShell: `$env:ECZANE_KODU='ECZ-34-001'; ...`). Eczane servisi `/wsdl`, `/saglik`, `/soap` sunar.

## Uclar

| Uc | Aciklama |
|---|---|
| `GET /wsdl` | WSDL kontrati |
| `GET /saglik` | Saglik ucu (`{"durum":"hazir"}`) |
| `POST /soap` | SOAP 1.1 uc noktasi |
| `GET /stok?barkod=&il=[&ilce=&enlem=&boylam=]` | StokSorgula (REST). Her eczane icin katalogda varsa `enlem`/`boylam` (eczanenin konumu, harita icin) doner; istekteki `enlem`/`boylam` ise `mesafeKm` icindir. Stok yoksa ve `ilce` verilmisse karsilanamayan talep kaydedilir. Stok > 0 adaylardan biri `onerilenMi` ile isaretlenir |
| `POST /ayirt` | Ayirt (REST, JSON govde: `barkod`, `eczaneKodu`; istege bagli `adet`, `hastaId` (yalniz yakin icin), `receteKalemId`). **Kimlik ister** |
| `GET /ayirt/{kod}[?hastaId=]` | AyirtmaDurum (REST). **Kimlik ister** |
| `POST /ayirt/{kod}/iptal` | AyirtmaIptal (REST, istege bagli govde `{"hastaId":1}`). **Kimlik ister** |
| `GET /eczane/ayirtmalar` | EczaneAyirtmalari (REST): eczacinin aktif eczanesindeki `BEKLIYOR`/`ONAYLANDI` ayirtmalar. **Kimlik + ECZACI rolu** |
| `POST /ayirt/{kod}/onayla` | AyirtmaOnayla (REST, govde yok): `BEKLIYOR -> ONAYLANDI`. **Kimlik + ECZACI rolu** |
| `POST /ayirt/{kod}/reddet` | AyirtmaReddet (REST, govde yok): `BEKLIYOR`/`ONAYLANDI -> IPTAL`. **Kimlik + ECZACI rolu** |
| `POST /ayirt/{kod}/teslim` | AyirtmaTeslimEt (REST, govde yok): `ONAYLANDI -> TESLIM_EDILDI`; recete kalemine bagliysa stok defterine `ALIM`. **Kimlik + ECZACI rolu** |
| `GET /eczane/stok?barkod=[&eczaneKodu=]` | EczaneStokOku (REST): eczacinin eczanesindeki fiziksel stok. **Kimlik + ECZACI rolu** |
| `POST /eczane/stok` | EczaneStokGuncelle (REST, JSON: `barkod`, `adet`; istege bagli `eczaneKodu`). **Kimlik + ECZACI rolu** |
| `GET /muadil?barkod=&il=[&enlem=&boylam=]` | MuadilOner (REST) |
| `GET /ayirtmalar[?hastaId=]` | Hastanin son 30 gundeki ayirtmalari, en yeni ustte (yalniz REST). `ilacAd` ve `eczaneAd` doner. Suresi dolanlar bu istekte `SURESI_DOLDU` yapilir. **Kimlik ister** |
| `GET /talep-haritasi[?il=&ilce=]` | Karsilanmayan talep listesi (yalniz REST; `dbo.vw_KarsilanmayanTalepHaritasi`). **Kimlik + ADMIN veya ECZACI**. Eczaci yalniz kendi eczane il/ilcesini gorur. Il/ilce eczane ortalamasi `merkezEnlem`/`merkezBoylam` |

Gateway uzerinden: `/api/ilacradar/<uc>` (ornek `/api/ilacradar/stok`). `wsdl` ve `saglik` disindaki uclar gateway'de JWT ister.

## Kimlik ve yetki

Ayirt, AyirtmaDurum ve AyirtmaIptal (REST ve SOAP) hasta adina, AyirtmaOnayla/AyirtmaReddet/AyirtmaTeslimEt/EczaneAyirtmalari eczane adina islemdir ve **kimlik ister**. `/talep-haritasi` da kimlik ister ve yalniz `ADMIN`/`ECZACI` icindir. Diger uclar (`/stok`, `/muadil`, `/wsdl`, `/saglik`) istemez.

- Kullanici, gateway'in JWT'den ekledigi `X-Kullanici-Id` basligindan okunur (`dbo.Kullanici.KullaniciId`). Baslik yoksa veya pozitif tam sayi degilse `401 KIMLIK_YOK` (SOAP'ta `soap:Fault`). `X-Kullanici-Rol` hasta islemlerinde kullanilmaz; eczaci islemlerinde `ECZACI` olmasi beklenir (asagida).
- `hastaId` verilmezse islem kullanicinin kendi hastasi (`dbo.Hasta.KullaniciId`) adina yapilir; kullanici hasta degilse `400 GECERSIZ_ISTEK`.
- `hastaId` baska bir hastaysa yalniz yakin yetkilidir: `Ayirt`/`AyirtmaIptal` icin ilac ekleme yetkili yakin (`dbo.fn_IlacEklemeYetkisi`), `AyirtmaDurum` icin hastayi gorebilen yakin (`dbo.fn_HastaErisimVarMi`). Degilse `403 YETKISIZ_ISLEM`. `ADMIN` her hasta icin yetkilidir.
- Ayirtma cozumlenen hastaya ait degilse `404 AYIRTMA_BULUNAMADI`.

### Eczaci islemleri

`AyirtmaOnayla`, `AyirtmaReddet`, `AyirtmaTeslimEt` ve `EczaneAyirtmalari`:

- `X-Kullanici-Rol` `ECZACI` degilse hemen `403 YETKISIZ_ISLEM` (erken kontrol). Asil karar `dbo.fn_EczaciEczaneYetkisi(@KullaniciId, ayirtmanin EczaneId'si)`'dedir: kullanici ECZACI rolunde olmali ve `dbo.EczaneCalisan`'da o eczane icin `AktifMi = 1` kaydi olmali. Pasif (gecmis) kayit yetki vermez; aksi halde `403 YETKISIZ_ISLEM`.
- Gecisler yalniz izinli sirada: onay `BEKLIYOR`'dan, red `BEKLIYOR`/`ONAYLANDI`'dan, teslim `ONAYLANDI`'dan; aksi `409 AYIRTMA_DURUMU_UYGUN_DEGIL`. Suresi dolmus ayirtma `SURESI_DOLDU` sayilir: onaylanamaz, reddedilemez, teslim edilemez.
- Teslimde ayirtma bir `ReceteKalemId`'ye bagliysa hastanin stok defterine `ALIM` hareketi `dbo.sp_IlacStokHareketKaydet` ile ayni transaction'da yazilir (`stokHareketiYazildi: true`); bagli degilse yalniz durum degisir (`false`). Teslim eczane stok kaynagindan da adedi dusurur (`stokDus`).
- `EczaneAyirtmalari` yaniti: `{"ayirtmalar":[{"ayirtmaKodu","durum","eczaneKodu","barkod","ilacAd","adet","hastaId","hastaAdSoyad","baslangicZamani","bitisZamani","kalanDakika"}]}` (bitise gore artan). `hastaAdSoyad` kuyrukta gosterilir; `hastaId` teslimde kimlik icindir.

Ornekler (yerel, gateway disinda baslik elle verilir; eczaci@eilac.local = kullanici 6, `ECZ-45-001`'de aktif):

```bash
curl http://127.0.0.1:4003/eczane/ayirtmalar -H "X-Kullanici-Id: 6" -H "X-Kullanici-Rol: ECZACI"
curl -X POST http://127.0.0.1:4003/ayirt/AYR-1A2B3C4D/onayla -H "X-Kullanici-Id: 6" -H "X-Kullanici-Rol: ECZACI"
curl -X POST http://127.0.0.1:4003/ayirt/AYR-1A2B3C4D/teslim -H "X-Kullanici-Id: 6" -H "X-Kullanici-Rol: ECZACI"
curl -X POST http://127.0.0.1:4003/ayirt/AYR-1A2B3C4D/reddet -H "X-Kullanici-Id: 6" -H "X-Kullanici-Rol: ECZACI"
```

SOAP (kimlik basliklari ayni; `ayirtmaKodu` disinda alan yok, `EczaneAyirtmalari` bos govdelidir):

```xml
<AyirtmaOnayla xmlns="http://eilac.local/ilacradar"><ayirtmaKodu>AYR-1A2B3C4D</ayirtmaKodu></AyirtmaOnayla>
<AyirtmaTeslimEt xmlns="http://eilac.local/ilacradar"><ayirtmaKodu>AYR-1A2B3C4D</ayirtmaKodu></AyirtmaTeslimEt>
<EczaneAyirtmalari xmlns="http://eilac.local/ilacradar"/>
```

**Servis yalniz gateway arkasinda calismalidir.** Kimlik basliklarina gateway disindan gelen isteklerde guvenilemez: `RADAR_PORT` (4003) dogrudan erisilebilirse herkes `X-Kullanici-Id` yazabilir. Portu dis aga acmayin. Ayrintilar: [docs/ILACRADAR.md](../../docs/ILACRADAR.md) (5. bolum).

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

Ayirt (kimlik gerekir; `hastaId` istege bagli ve yalniz yakin icin, `adet` istege bagli, `receteKalemId` istege bagli; ayirtma `dbo.IlacAyirtma`'ya `BEKLIYOR` durumunda yazilir, en fazla 60 dk. Kalem hastaya ve barkoda aitse `ReceteKalemId` yazilir):

```xml
<Ayirt xmlns="http://eilac.local/ilacradar"><barkod>8699569090717</barkod><eczaneKodu>ECZ-06-001</eczaneKodu><adet>1</adet><hastaId>1</hastaId><receteKalemId>1</receteKalemId></Ayirt>
```

AyirtmaDurum ve AyirtmaIptal (`ayirtmaKodu`; `hastaId` istege bagli ve yalniz yakin icin; ayirtma cozumlenen hastaya ait degilse `AYIRTMA_BULUNAMADI` doner). Asagidaki ornekler yakin olarak Ayse'nin (`hastaId` 1) adina islem yapar; kendi adinaysa `hastaId` yazilmaz:

```xml
<AyirtmaDurum xmlns="http://eilac.local/ilacradar"><ayirtmaKodu>AYR-1A2B3C4D</ayirtmaKodu><hastaId>1</hastaId></AyirtmaDurum>
<AyirtmaIptal xmlns="http://eilac.local/ilacradar"><ayirtmaKodu>AYR-1A2B3C4D</ayirtmaKodu><hastaId>1</hastaId></AyirtmaIptal>
```

MuadilOner:

```xml
<MuadilOner xmlns="http://eilac.local/ilacradar"><barkod>8699514010103</barkod><il>Ankara</il></MuadilOner>
```

Hata ornegi (HTTP 500, SOAP 1.1 geregi): `<soap:Fault><faultcode>soap:Client</faultcode><faultstring>...</faultstring><detail><IlacRadarHata xmlns="http://eilac.local/ilacradar"><kod>STOK_YOK</kod>...`

## Ornek REST istekleri

```bash
# Kimlik gerektiren uclarda gateway'in ekledigi baslik elle verilir (yalniz yerel deneme; gateway disinda bu baslik gercek kimlik degildir)
curl "http://127.0.0.1:4003/stok?barkod=8699525095015&il=Istanbul"
curl "http://127.0.0.1:4003/stok?barkod=8699569090717&il=Istanbul&ilce=Kadikoy"   # stok yok -> talep kaydi
curl "http://127.0.0.1:4003/muadil?barkod=8699514010103&il=Ankara"
curl -X POST http://127.0.0.1:4003/ayirt -H "Content-Type: application/json" -H "X-Kullanici-Id: 2" \
  -d '{"barkod":"8699569090717","eczaneKodu":"ECZ-06-001","adet":1,"receteKalemId":1}'
curl "http://127.0.0.1:4003/ayirt/AYR-1A2B3C4D" -H "X-Kullanici-Id: 2"
curl -X POST http://127.0.0.1:4003/ayirt/AYR-1A2B3C4D/iptal -H "Content-Type: application/json" -H "X-Kullanici-Id: 3" -d '{"hastaId":1}'   # yakin (Mehmet) Ayse adina
curl "http://127.0.0.1:4003/talep-haritasi?il=Istanbul"
```

`POST /ayirt` basarida `201` doner:

```json
{"ayirtmaKodu":"AYR-1A2B3C4D","durum":"BEKLIYOR","eczaneKodu":"ECZ-06-001","barkod":"8699569090717","adet":1,
 "baslangicZamani":"2026-12-06T12:59:03Z","bitisZamani":"2026-12-06T13:59:03Z","sureDakika":60}
```

`GET /ayirt/{kod}` yanitinda `kalanDakika`, `ilacAd` ve `eczaneAd` vardir; suresi dolan ayirtma `SURESI_DOLDU` olarak gorunur. `GET /ayirtmalar` yaniti: `{"ayirtmalar":[{"ayirtmaKodu","durum","eczaneKodu","eczaneAd","barkod","ilacAd","adet","baslangicZamani","bitisZamani","kalanDakika"}]}`. `GET /talep-haritasi` yaniti: `{"talepler":[{"il","ilce","ilacId","ilacAd","etkenMadde","talepSayisi","karsilanmayanSayisi","sonTalepZamani"[,"merkezEnlem","merkezBoylam"]}]}`; `merkezEnlem`/`merkezBoylam`, o il/ilcedeki konumlu eczanelerin (`dbo.Eczane`) ortalama konumudur ve eczanesi olmayan ilcede yoktur.

Hatalar JSON: `{"timestamp","path","status","error","kod","mesaj","requestId"}`. Esleme: `GECERSIZ_*` -> 400, `KIMLIK_YOK` -> 401, `YETKISIZ_ISLEM` -> 403, `*_BULUNAMADI` -> 404, `STOK_YOK`, `AYIRTMA_DURUMU_UYGUN_DEGIL` ve `RECETE_KALEM_UYUMSUZ` -> 409, `SUNUCU_HATASI` -> 500, `VERITABANI_YOK` ve `ECZANE_ERISILEMEZ` -> 503, yanlis metot -> 405.

## Klasor yapisi

| Yol | Gorev |
|---|---|
| `wsdl/ilacradar.wsdl` | Kontrat |
| `src/soap/` | SOAP adaptoru (XML <-> is katmani) |
| `src/rest/` | REST adaptoru (JSON <-> is katmani) |
| `src/is/` | Is kurallari ve ortak hata turleri |
| `src/veri/depo.js` | **Tek** veri erisim modulu (MSSQL, parametreli sorgular) |
| `src/veri/baglanti.js` | Baglanti havuzu ve parametreli sorgu yardimcisi |
| `src/veri/stokKaynagi.js` | Eczane stogu kaynagi: yerel ornek veri veya uzak eczane servisleri (broker) |
| `src/veri/eczaneIstemci.js` | Eczane stok servisine SOAP istemcisi |
| `src/eczane/` | Eczane stok servisi (`eczaneSunucu.js`) ve kayit defterine yayin/canlilik (`yayinlayici.js`) |
| `src/kayit/` | Servis kayit defteri (registry) |
| `src/dagitik.js` | Kayit defteri + 9 eczane (4101-4109; Manisa `ECZ-45-001..006` 4104-4109) + broker'i birlikte baslatir |
| `wsdl/eczane-stok.wsdl`, `openapi/kayit-defteri.yaml` | Dagitik yapinin kontratlari |
| `data/stoklar.json` | Ornek eczane stoklari (eczane kodu -> barkod -> adet) |
| `test/` | node:test testleri; `sahte-depo.js` + `veri/` yalniz testlerde kullanilir |

## Ornek veri

- Ilac, eczane ve ayirtma verisi `database/08_ornek_veri.sql` ile yuklenen EIlacDB'den gelir (6 ilac; eczaneler `ECZ-34-001` Istanbul, `ECZ-06-001` Ankara, `ECZ-35-001` Izmir ve Manisa'da `ECZ-45-001..006`, ikincisi `database/18_ilacradar_eczane.sql`'den; eczaci kullanicilari `eczaci@eilac.local` ve `eczaci2@eilac.local`).
- `data/stoklar.json` **ornek/uydurma** adetlerdir; SQL'de karsiligi yoktur, cunku stok verisinin sahibi eczanedir (bkz. docs/ILACRADAR.md). Kullanilabilir stok = eczane stogu - aktif (suresi dolmamis `BEKLIYOR`/`ONAYLANDI`) ayirtmalar. Manisa stoklari bilerek karisiktir: ayni ilac bazi eczanelerde var, bazilarinda yok; Glifor (`8699569090717`) Manisa'da hicbir eczanede yoktur (talep ve muadil demosu icin; muadili Glukofen vardir).

## Aktif ek is kurallari

Broker, stok > 0 adaylar icinden mesafe, nobet ve guven ile tek eczane onerir (`onerilenMi`); kullanici listeden baska eczane secebilir. Ayirt istegindeki istege bagli `receteKalemId` hastaya, barkoda ve etkin receteye aitse `dbo.IlacAyirtma.ReceteKalemId` yazilir; teslimde hasta stok defterine `ALIM` duser. ("Gelince haber ver", teslimde eczane stogunun dusulmesi, eczane basina SOAP servisi, registry, broker, eczaci onay/red/teslim ve talep haritasi da **Aktif**'tir; talep haritasinin SOAP karsiligi bilerek yoktur.)
