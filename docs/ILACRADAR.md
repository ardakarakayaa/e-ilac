# IlacRadar

Anlik eczane stogu, ayirtma ve muadil onerisi servisi. Sahibi: Burak. Kod ve calistirma: [services/ilac-radar/README.md](../services/ilac-radar/README.md). Kontrat: `services/ilac-radar/wsdl/ilacradar.wsdl`.

> Durum etiketleri: **Aktif** = bu repoda calisiyor, **Planned** = henuz yazilmadi.

## 1) Mimari

```
Vue (frontend) -> Gateway (Spring Boot, /api/ilacradar/**) -> IlacRadar servisi (:4003)
                                                                 |- REST adaptoru  (/stok, /ayirt, /ayirt/{kod}, /ayirt/{kod}/iptal, /muadil, /talep-haritasi)
                                                                 |- SOAP adaptoru  (POST /soap, WSDL: GET /wsdl)
                                                                 |       \  her ikisi ayni is katmanini cagirir
                                                                 |- Is katmani     (src/is/radar.js, ortak hata turleri)
                                                                 '- Veri erisimi   (src/veri/depo.js) -> EIlacDB (MSSQL, eilac_app / rol_uygulama)
                                                                                    + eczane stoku (src/veri/stokKaynagi.js)
```

- **Contract-first:** once WSDL, sonra kod. Islemler `StokSorgula`, `Ayirt`, `MuadilOner`, `AyirtmaDurum`, `AyirtmaIptal`; listeler `complexType` (Eczane, Muadil), JSON string degil.
- **Iki binding, tek mantik:** SOAP ve REST adaptorleri yalniz donusum yapar; dogrulama, siralama ve ayirtma kurallari tek yerde (`src/is/radar.js`). Hata eslemesi ortak hata turlerinden: SOAP'ta `soap:Fault`, REST'te HTTP durum kodu.
- **Gevsek bagimlilik:** servis baska servisin ic yapisina bagli degildir; gateway yalniz HTTP/SOAP kontratini gorur.
- **Durumsuzluk:** istekler arasi durum bellekte tutulmaz; ayirtma ve talep verisi veritabanindadir, kullanilabilir stok her sorguda turetilir (bkz. 4). Zamanlayici yoktur: suresi dolan ayirtmalar bir sonraki ayirtma/durum/iptal isteginde `SURESI_DOLDU` yapilir.
- **Veritabani ilkeleri:** servis yalniz `rol_uygulama` yetkili `eilac_app` login'iyle baglanir; tum sorgular parametrelidir; muadil kurali `dbo.fn_MuadilIlaclar`, harita `dbo.vw_KarsilanmayanTalepHaritasi` icindedir, kodda tekrarlanmaz. Veri erisimi tek modulde (`src/veri/depo.js`) toplanir; is katmani depoyu enjekte alir, testler bellek ici sahte depo kullanir.

## 2) Tasarim karari: stok verisinin sahibi eczane servisidir

Stok bilgisi merkezi veritabaninda (ornegin bir `EczaneStok` tablosunda) tutulmaz. Her eczane kendi stok verisinin sahibidir ve stok **anlik olarak eczanenin kendi servisinden** sorgulanir.

Gerekce:
- Merkezi/toplu stok yaklasimi (e-Nabiz'daki gibi) eczane stogunu gecikmeli, cogu zaman bir onceki gunun verisiyle gosterir. Hasta eczaneye gittiginde ilac olmayabilir. Ayirtmanin amaci tam bunu onlemektir.
- Stok dakikalar icinde degisir; merkezde kopyasini tutmak surekli senkronizasyon ve tutarsizlik riski getirir.
- Veri sahipligi eczanede kalir: eczane stogunu kendi sistemiyle yonetir, merkez yalniz kontrat uzerinden sorar (gevsek bagimlilik).

Sonuc: `database/` icinde eczane stogu tablosu **yoktur ve eklenmesi planlanmaz**. Merkezi veritabani yalniz `dbo.Eczane` (katalog), `dbo.IlacAyirtma`, `dbo.IlacTalep`, `dbo.StokHaberVer` gibi IlacRadar'in kendi kayitlarini tutar.

Eczane servisleri henuz ayri degildir (**Planned**): stok, **eczane kodu -> barkod -> adet** biciminde ayrilmis ornek veridir (`data/stoklar.json`) ve yalniz `src/veri/stokKaynagi.js` uzerinden okunur. Eczane servisleri geldiginde bu modul eczane servisine SOAP cagrisi yapacak sekilde degisir; veritabani semasi etkilenmez.

Veritabaninda eczane stogu tablosu olmamasi eksik degil, bilincli bir tercihtir; Arda'nin sema degisikligi yapmasi gerekmez.

## 3) Ayirtma akisi

Durumlar (`dbo.IlacAyirtma.Durum`): `BEKLIYOR -> ONAYLANDI -> TESLIM_EDILDI` ya da `SURESI_DOLDU` / `IPTAL`. Sure en fazla 60 dakikadir (`CK_IlacAyirtma_Sure`).

| Adim | Durum |
|---|---|
| Hasta `StokSorgula` ile eczaneleri gorur, yoksa `MuadilOner` ile ayni etken maddeli ilacin stokunu arar | **Aktif** |
| `Ayirt`: `hastaId` zorunlu; tek transaction'da stok kontrol edilir (kilitli), ayirtma `dbo.IlacAyirtma`'ya `BEKLIYOR` olarak yazilir, bitis = baslangic + 60 dk (veritabani saati) | **Aktif** |
| `AyirtmaDurum`: durum ve kalan dakika; suresi dolmussa `SURESI_DOLDU` | **Aktif** |
| `AyirtmaIptal`: yalniz `BEKLIYOR`/`ONAYLANDI` ayirtma `IPTAL` olur, stok serbest kalir | **Aktif** |
| Sure dolumu (`SURESI_DOLDU`): ayirtma/durum/iptal isteklerinde toplu `UPDATE` ile | **Aktif** |
| Eczaci ayirtmayi onaylar (`ONAYLANDI`) | **Planned** |
| Teslim (`TESLIM_EDILDI`; bugun yalniz `sp_IlacStokHareketKaydet` ALIM hareketi yapar) | **Planned** (servis tarafinda) |

Kullanilabilir stok = eczane stogu - aktif ayirtmalarin (`BEKLIYOR`/`ONAYLANDI`, suresi dolmamis) toplam adedi. Ayirtmalar ve stok kontrolu ayni transaction'da `UPDLOCK, HOLDLOCK` ile kilitlendigi icin es zamanli istekler stogu asamaz. Ayirtmalara yalniz sahibi (`hastaId`) erisir; baska hastanin ayirtmasi `AYIRTMA_BULUNAMADI` doner. Ayirtma, durum ve iptal islemleri ayrica gateway'in ilettigi `X-Kullanici-Id` basligindaki kullanicinin bu `hastaId`'ye erisimini `dbo.fn_HastaErisimVarMi` ile denetler (hastanin kendisi, yakini, receteyi yazan doktor, ADMIN). Kimlik basligi yoksa `401` (`KIMLIK_YOK`), kullanicinin hastaya erisimi yoksa `403` (`YETKI_YOK`) doner. SOAP islemleri de ayni denetimi uygular.

Hata durumlari: gecersiz barkod/istek (400, `soap:Client`), kimlik yok (401), hastaya erisim yok (403), ilac/eczane/hasta/ayirtma yok (404), yetersiz stok ve uygun olmayan durum (409), veritabani yok (503, `soap:Server`). Bkz. servis README'sindeki hata tablosu.

## 4) Veri kaynaklari, talep ve harita

| Islev | Kaynak |
|---|---|
| Ilac, etken madde | `dbo.Ilac`, `dbo.EtkenMadde` |
| Muadil | `dbo.fn_MuadilIlaclar` (kural veritabaninda; kodda tekrarlanmaz) |
| Eczane (`eczaneKodu` = `IlacRadarRefId`) | `dbo.Eczane` |
| Ayirtma | `dbo.IlacAyirtma` |
| Stok | eczane servisinin verisi (bugun `data/stoklar.json`, bkz. 2) |
| Karsilanamayan talep | `dbo.IlacTalep` |
| Talep haritasi | `dbo.vw_KarsilanmayanTalepHaritasi` |

**Karsilanamayan talep:** `StokSorgula` istegine istege bagli `ilce` verilmisse ve ildeki hicbir eczanede kullanilabilir stok yoksa `dbo.IlacTalep`'e `Durum='KARSILANAMADI'`, `KaynakServis='ILACRADAR'` satiri yazilir (`IlacTalep.Ilce` NOT NULL oldugu icin ilce verilmezse kayit yazilmaz; deger uydurulmaz). Il/ilce eczane katalogundaki yazimiyla saklanir (Istanbul / İstanbul tek satirda toplanir). Talep yazilamazsa arama basarili doner, hata loglanir. `MuadilOner` talep yazmaz.

**Talep haritasi:** `GET /talep-haritasi?il=&ilce=` gorunumu okur (il verilmezse en fazla 500 satir, karsilanmayan sayisina gore azalan). Yalniz REST sunulur: harita on yuz icin bir okuma modelidir, SOAP kontratinda karsiligi yoktur (**Planned**, gerekirse eklenir).

Il/ilce karsilastirmasi `Latin1_General_100_CI_AI` collation'iyla yapilir: buyuk-kucuk harf ve Turkce karakter farki yok sayilir (`Istanbul` = `İstanbul`).

Ornek veri `database/08_ornek_veri.sql` ile yuklenir: 6 ilac, 3 eczane (`ECZ-34-001` Istanbul, `ECZ-06-001` Ankara, `ECZ-35-001` Izmir). Stok adetleri uydurmadir.

## 5) Gateway uzerinden kullanim

On yuz ve diger istemciler IlacRadar'a dogrudan degil, gateway uzerinden (`/api/ilacradar/**`) baglanir. Gateway yolun ilk iki parcasini (`/api/ilacradar`) keser ve istegi servise iletir (`/api/ilacradar/stok` -> `/stok`); yanita `X-Servis: ilacradar` basligi eklenir. `X-Correlation-Id` istekten okunur (yoksa gateway uretir) ve servise aktarilir.

Bu bolumdeki ornekler yerelde uctan uca denenmistir (gateway -> IlacRadar -> EIlacDB).

### Hazirlik

1. SQL Server calisiyor, TCP/IP acik (`localhost:1433`) ve `npm run db:kur` ile kurulmus olmali (bkz. `docs/KURULUM.md`). Ornek veri `database/08_ornek_veri.sql` ile gelir.
2. Kok `.env` hazir olmali: `MSSQL_*`, `JWT_SECRET` (en az 32 karakter), `MSSQL_JDBC_*` (gateway girisi icin). Gateway ve IlacRadar ayni `.env`'i okur.
3. IlacRadar'i baslatin (`cd services/ilac-radar && npm ci` bir kez):

```bash
RADAR_PORT=4003 node services/ilac-radar/src/index.js
```

```powershell
$env:RADAR_PORT=4003; node services/ilac-radar/src/index.js
```

4. Gateway'i baslatin. Varsayilan port 8080'dir (`GATEWAY_PORT`); 8080 baska bir uygulamada (ornegin Tomcat) kullaniliyorsa baska bir port verin. Asagidaki ornekler **8090** kullanir:

```bash
cd gateway && GATEWAY_PORT=8090 ./mvnw.cmd -B spring-boot:run
```

```powershell
cd gateway; $env:GATEWAY_PORT=8090; .\mvnw.cmd -B spring-boot:run
```

Kontrol: `curl http://localhost:8090/api/health` -> `{"durum":"UP",...}` ve `curl http://localhost:8090/api/ilacradar/saglik` -> `{"durum":"hazir","sahip":"Burak","veritabani":"bagli"}`.

### Giris ve token

Ornek hasta kullanicisi: `ayse@eilac.local` (rol `HASTA`). Demo parola `database/08_ornek_veri.sql` dosyasinin basliginda yazilidir (tum ornek kullanicilar icin ayni); bu belgeye yazilmaz.

```bash
curl -s -X POST http://localhost:8090/api/auth/giris \
  -H "Content-Type: application/json" \
  -d '{"eposta":"ayse@eilac.local","sifre":"<demo parola>"}'
```

Yanit (`200`): `{"token":"<JWT>","tip":"Bearer","sureSaniye":7200,"kullaniciId":2,"rol":"HASTA","ad":"Ayse Yilmaz"}`. Token'i bir degiskene alin; sonraki isteklerde `Authorization: Bearer ...` basligiyla gonderilir:

```bash
TOKEN=$(curl -s -X POST http://localhost:8090/api/auth/giris -H "Content-Type: application/json" \
  -d '{"eposta":"ayse@eilac.local","sifre":"<demo parola>"}' | sed 's/.*"token":"\([^"]*\)".*/\1/')
```

Girisin yaniti `hastaId` icermez. Ayse'nin `hastaId` degeri `dbo.Hasta` tablosundan `1`'dir (`KullaniciId=2`); IlacRadar ayirtma uclari `hastaId`'yi istek govdesinde/sorgusunda ister. Kullanicinin erisebildigi hastalar `GET /api/auth/hastalar` ile listelenir. Ayse'nin token'i ile erisimi olmayan bir `hastaId` (ornegin Elif, `hastaId=2`) verilirse ayirtma, durum ve iptal `403` (`YETKI_YOK`) doner.

### Ornek istekler ve beklenen yanitlar

Asagida `G=http://localhost:8090` ve `H="Authorization: Bearer $TOKEN"` kullanilmistir. Glifor barkodu `8699569090717`'dir (TITCK listesiyle uyumlu; `database/08_ornek_veri.sql`).

**Stok sorgula** (`200`): ildeki eczaneler, stoku olanlar once; `enlem`/`boylam` verilirse `mesafeKm` dolar.

```bash
curl -s -H "$H" "$G/api/ilacradar/stok?barkod=8699569090717&il=Ankara&enlem=39.92&boylam=32.85"
```

```json
{"ilac":{"barkod":"8699569090717","ad":"Glifor 1000 mg","etkenMadde":"Metformin"},
 "eczaneler":[{"eczaneKodu":"ECZ-06-001","ad":"Kizilay Eczanesi","il":"Ankara","ilce":"Cankaya","nobetciMi":false,"adet":4,"guvenSkoru":4.5,"mesafeKm":0.4}]}
```

(Gercek yanitta `ad`/`il`/`ilce` Turkce karakterlidir.) Stok yoksa ve `ilce` verilmisse karsilanamayan talep kaydedilir:

```bash
curl -s -H "$H" "$G/api/ilacradar/stok?barkod=8699569090717&il=Istanbul&ilce=Kadikoy"   # adet: 0, dbo.IlacTalep'e satir
```

**Muadil** (`200`): ayni etken maddeli ilaclar ve stogu olan eczaneler.

```bash
curl -s -H "$H" "$G/api/ilacradar/muadil?barkod=8699514010103&il=Ankara"
```

```json
{"ilac":{"barkod":"8699514010103","ad":"Parol 500 mg","etkenMadde":"Parasetamol"},
 "muadiller":[{"barkod":"8699522520015","ad":"Calpol 120 mg/5 ml","form":"SURUP","doz":"120 mg/5 ml","uretici":"GSK",
   "eczaneler":[{"eczaneKodu":"ECZ-06-001","adet":5,"nobetciMi":false,"guvenSkoru":4.5,"ad":"...","il":"...","ilce":"..."}]}]}
```

**Talep haritasi** (`200`): il (ve istege bagli ilce) bazinda karsilanmayan talepler.

```bash
curl -s -H "$H" "$G/api/ilacradar/talep-haritasi?il=Istanbul"
```

```json
{"talepler":[{"il":"...","ilce":"...","ilacId":1,"ilacAd":"Glifor 1000 mg","etkenMadde":"Metformin","talepSayisi":1,"karsilanmayanSayisi":1,"sonTalepZamani":"2026-12-22T12:23:46Z"}]}
```

**Ayirt** (`201`): ayirtma `BEKLIYOR` durumunda, 60 dk gecerli; `hastaId` zorunludur.

```bash
curl -s -H "$H" -X POST "$G/api/ilacradar/ayirt" -H "Content-Type: application/json" \
  -d '{"barkod":"8699569090717","eczaneKodu":"ECZ-06-001","adet":1,"hastaId":1}'
```

```json
{"ayirtmaKodu":"AYR-63E3D094","durum":"BEKLIYOR","eczaneKodu":"ECZ-06-001","barkod":"8699569090717","adet":1,
 "baslangicZamani":"2026-12-22T12:23:46Z","bitisZamani":"2026-12-22T13:23:46Z","sureDakika":60}
```

**Ayirtma durumu** (`200`) ve **iptal** (`200`); `{kod}` ayirtma kodudur:

```bash
curl -s -H "$H" "$G/api/ilacradar/ayirt/AYR-63E3D094?hastaId=1"
# {"ayirtmaKodu":"AYR-63E3D094","durum":"BEKLIYOR",...,"kalanDakika":60}
curl -s -H "$H" -X POST "$G/api/ilacradar/ayirt/AYR-63E3D094/iptal" -H "Content-Type: application/json" -d '{"hastaId":1}'
# {"ayirtmaKodu":"AYR-63E3D094","durum":"IPTAL"}
```

Iptal edilmis (veya suresi dolmus) ayirtma tekrar iptal edilirse `409` ve `kod: AYIRTMA_DURUMU_UYGUN_DEGIL` doner. Baska hastanin veya olmayan ayirtma `404` (`AYIRTMA_BULUNAMADI`) verir. Oturum acan kullanicinin erisimi olmayan `hastaId` icin istek `403` (`YETKI_YOK`) verir.

**SOAP** (ayni token, `Content-Type: text/xml`): `POST $G/api/ilacradar/soap`; govde ve islemler icin servis README'sine bakin.

### Kimlik dogrulama ve acik uclar

| Cagri | Token yok | Gecerli token |
|---|---|---|
| `GET /api/ilacradar/wsdl` | `200` (herkese acik) | `200` |
| `GET /api/ilacradar/saglik` | `200` (herkese acik) | `200` |
| `/api/ilacradar/stok`, `/muadil`, `/talep-haritasi`, `/ayirt`, `/ayirt/{kod}`, `/ayirt/{kod}/iptal`, `/soap` | `401` | `200`/`201` |
| Bozuk/yanlis token | `401` | - |

Hata yanitlari servisin JSON formatindadir (`kod`, `mesaj`, `requestId`): ornegin gecersiz barkod `400` (`GECERSIZ_BARKOD`), yetersiz stok `409` (`STOK_YOK`), olmayan hasta `404` (`HASTA_BULUNAMADI`), erisimi olmayan hasta `403` (`YETKI_YOK`).

### Yetki ve korelasyon

- Ayirtma, durum ve iptal islemlerinde `hastaId`, gateway'in JWT'den yazdigi `X-Kullanici-Id` ile `dbo.fn_HastaErisimVarMi` uzerinden karsilastirilir. Gecerli bir token ile erisimi olmayan bir hasta adina ayirtma acilamaz, durumu gorulemez ve iptal edilemez; yanit `403` (`YETKI_YOK`) olur. Hasta yakini, erisebildigi hasta adina islem yapabilir.
- Gateway yanitlarinda `X-Correlation-Id` bir kez doner. Servis ayni basligi yazsa da gateway, yanit gonderilmeden once basligi tek degere indirir.

## 6) Planned: dagitik yapi ve ek kapsam

Hicbiri henuz yazilmadi:

- **Eczane basina SOAP servis saglayici:** her eczane ayri bir servis olarak kendi stokunu sunar; registry'ye kendini yayinlar.
- **Broker:** uygun eczaneleri registry'den bulur (mesafe, nobet, guven skoru) ve SOAP ile baglanir. Siralama kurali bugun `src/is/radar.js` icindeki `eczaneSirala` ile yerel olarak uygulanir.
- **Eczaci onayli ayirtma:** `BEKLIYOR -> ONAYLANDI -> ...` gecisleri (bkz. 3).
- **"Gelince haber ver"** (`dbo.StokHaberVer`). Karsilanmayan talep kaydi ve talep haritasi (`GET /talep-haritasi`, `dbo.IlacTalep`, `dbo.vw_KarsilanmayanTalepHaritasi`) calisiyor; bkz. 4 ve 5.
