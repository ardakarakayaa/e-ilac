# IlacRadar

Anlik eczane stogu, ayirtma ve muadil onerisi servisi. Sahibi: Burak. Kod ve calistirma: [services/ilac-radar/README.md](../services/ilac-radar/README.md). Kontrat: `services/ilac-radar/wsdl/ilacradar.wsdl`.

> Durum etiketleri: **Aktif** = bu repoda calisiyor, **Planned** = henuz yazilmadi.

## 1) Mimari

```
Vue (frontend) -> Gateway (Spring Boot, /api/ilacradar/**) -> IlacRadar servisi (:4003)
                                                                 |- REST adaptoru  (/stok, /ayirt, /ayirt/{kod}, /ayirt/{kod}/iptal, /ayirtmalarim, /muadil, /talep-haritasi,
                                                                 |                   eczaci: /eczane/ayirtmalar, /ayirt/{kod}/onayla|reddet|teslim)
                                                                 |- SOAP adaptoru  (POST /soap, WSDL: GET /wsdl)
                                                                 |       \  her ikisi ayni is katmanini cagirir
                                                                 |- Is katmani     (src/is/radar.js, ortak hata turleri)
                                                                 '- Veri erisimi   (src/veri/depo.js) -> EIlacDB (MSSQL, eilac_app / rol_uygulama)
                                                                                    + eczane stoku (src/veri/stokKaynagi.js: yerel ornek veri
                                                                                      veya eczane servislerine SOAP, bkz. 7)
```

- **Contract-first:** once WSDL, sonra kod. Islemler `StokSorgula`, `Ayirt`, `MuadilOner`, `AyirtmaDurum`, `AyirtmaIptal` (hasta tarafi) ve `AyirtmaOnayla`, `AyirtmaReddet`, `AyirtmaTeslimEt`, `EczaneAyirtmalari` (eczaci tarafi); listeler `complexType` (Eczane, Muadil), JSON string degil.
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

Stok yalniz `src/veri/stokKaynagi.js` uzerinden okunur ve iki kaynagi vardir: **uzak** (eczane basina SOAP servisi, kayit defterinden bulunur; **Aktif**, bkz. 7) ve **yerel** (`data/stoklar.json`, **eczane kodu -> barkod -> adet** biciminde ornek veri; eczane servisleri calismadan gelistirme ve testler icin varsayilan). Eczane stok servisi de stogunu bu dosyadaki kendi kaydindan okur. Veritabani semasi etkilenmez.

Veritabaninda eczane stogu tablosu olmamasi eksik degil, bilincli bir tercihtir; Arda'nin sema degisikligi yapmasi gerekmez.

## 3) Ayirtma akisi

Durumlar (`dbo.IlacAyirtma.Durum`): `BEKLIYOR -> ONAYLANDI -> TESLIM_EDILDI` ya da `SURESI_DOLDU` / `IPTAL`. Sure en fazla 60 dakikadir (`CK_IlacAyirtma_Sure`).

```
                 Ayirt (hasta)                 AyirtmaOnayla (eczaci)           AyirtmaTeslimEt (eczaci)
   (yok) ------------------------> BEKLIYOR ------------------------> ONAYLANDI ------------------------> TESLIM_EDILDI
                                      |  \                               |                                 (son durum;
                                      |   \  AyirtmaReddet (eczaci)      |                                  receteye bagliysa
                                      |    '------------------------.    |                                  stok defterine ALIM)
                AyirtmaIptal (hasta)  |                             v    |  AyirtmaReddet / AyirtmaIptal
                                      '--------------------------> IPTAL <'
   BEKLIYOR veya ONAYLANDI iken BitisZamani gecerse (bir sonraki istekte) -> SURESI_DOLDU  (son durum)
```

Tek kaynak gecis tablosu (`src/is/radar.js`): `AyirtmaOnayla` yalniz `BEKLIYOR`; `AyirtmaReddet` `BEKLIYOR` veya `ONAYLANDI`; `AyirtmaTeslimEt` yalniz `ONAYLANDI` ayirtmaya uygulanir. Baska durumdan istenirse `AYIRTMA_DURUMU_UYGUN_DEGIL` (409). `TESLIM_EDILDI`, `IPTAL` ve `SURESI_DOLDU` son durumlardir.

| Adim | Durum |
|---|---|
| Hasta `StokSorgula` ile eczaneleri gorur, yoksa `MuadilOner` ile ayni etken maddeli ilacin stokunu arar | **Aktif** |
| `Ayirt`: hasta oturumdaki kullanicidan turetilir (bkz. 5); tek transaction'da stok kontrol edilir (kilitli), ayirtma `dbo.IlacAyirtma`'ya `BEKLIYOR` olarak yazilir, bitis = baslangic + 60 dk (veritabani saati) | **Aktif** |
| `AyirtmaDurum`: durum ve kalan dakika; suresi dolmussa `SURESI_DOLDU` | **Aktif** |
| `AyirtmaIptal`: yalniz `BEKLIYOR`/`ONAYLANDI` ayirtma `IPTAL` olur, stok serbest kalir | **Aktif** |
| `GET /ayirtmalarim`: hastanin son 30 gundeki ayirtmalari, en yeni ustte; suresi dolanlar bu istekte kapatilir. Yalniz REST (asagida gerekce) | **Aktif** |
| Sure dolumu (`SURESI_DOLDU`): ayirtma/durum/iptal isteklerinde toplu `UPDATE` ile | **Aktif** |
| `EczaneAyirtmalari`: eczacinin aktif calistigi eczanenin acik (`BEKLIYOR`/`ONAYLANDI`, suresi dolmamis) ayirtmalari, bitise gore artan (bkz. 5, eczaci yetkisi) | **Aktif** |
| `AyirtmaOnayla`: eczaci `BEKLIYOR` ayirtmayi `ONAYLANDI` yapar | **Aktif** |
| `AyirtmaReddet`: eczaci `BEKLIYOR`/`ONAYLANDI` ayirtmayi `IPTAL` yapar, stok serbest kalir | **Aktif** |
| `AyirtmaTeslimEt`: eczaci `ONAYLANDI` ayirtmayi `TESLIM_EDILDI` yapar. Ayirtma bir `ReceteKalemId`'ye bagliysa hastanin stok defterine `ALIM` hareketi `dbo.sp_IlacStokHareketKaydet` ile ayni transaction'da yazilir; bagli degilse yalniz durum degisir | **Aktif** |

Suresi dolmus ayirtma onaylanamaz, reddedilemez ve teslim edilemez (`SURESI_DOLDU` sayilir, 409). `ReceteKalemId` su an `Ayirt` ile doldurulmaz (istek kontratinda yok); bu alan baska bir akis tarafindan baglanirsa teslim stok hareketini yazar. Bagli olmayan ayirtmanin tesliminde hareket yazilmaz ve `stokHareketiYazildi` `false` doner.

**Bilinen sinir:** eczane stogunun sahibi eczane servisidir (bkz. 2). Teslimden sonra ayirtma aktif sayilmadigi icin kullanilabilir stok formulunde dusulmez; eczanenin kendi stok dosyasi/servisi teslim edilen adedi dusmedikce stok sorgusu o adedi yeniden gosterir. Teslimin eczane servisine bildirilmesi **Planned**.

Kullanilabilir stok = eczane stogu - aktif ayirtmalarin (`BEKLIYOR`/`ONAYLANDI`, suresi dolmamis) toplam adedi. Ayirtmalar ve stok kontrolu ayni transaction'da `UPDLOCK, HOLDLOCK` ile kilitlendigi icin es zamanli istekler stogu asamaz. Ayirtma islemleri oturumdaki kullanicinin kendi hastasi veya yetkili yakini oldugu hasta adina yapilir (bkz. 5); ayirtma cozumlenen hastaya ait degilse `AYIRTMA_BULUNAMADI` doner.

Hata durumlari: gecersiz barkod/istek (400, `soap:Client`), kimlik yok (401), yetkisiz islem (403), ilac/eczane/hasta/ayirtma yok (404), yetersiz stok ve uygun olmayan durum (409), veritabani yok veya hedef eczane servisine ulasilamadi (`ECZANE_ERISILEMEZ`) (503, `soap:Server`). Bkz. servis README'sindeki hata tablosu.

## 4) Veri kaynaklari, talep ve harita

| Islev | Kaynak |
|---|---|
| Ilac, etken madde | `dbo.Ilac`, `dbo.EtkenMadde` |
| Muadil | `dbo.fn_MuadilIlaclar` (kural veritabaninda; kodda tekrarlanmaz) |
| Eczane (`eczaneKodu` = `IlacRadarRefId`) | `dbo.Eczane` |
| Ayirtma | `dbo.IlacAyirtma` |
| Stok | eczane servisinin verisi (eczane stok servisi veya yerel `data/stoklar.json`, bkz. 2 ve 7) |
| Karsilanamayan talep | `dbo.IlacTalep` |
| Talep haritasi | `dbo.vw_KarsilanmayanTalepHaritasi` |

**Karsilanamayan talep:** `StokSorgula` istegine istege bagli `ilce` verilmisse, ildeki **tum eczanelere ulasilmissa** ve hicbirinde kullanilabilir stok yoksa `dbo.IlacTalep`'e `Durum='KARSILANAMADI'`, `KaynakServis='ILACRADAR'` satiri yazilir (`IlacTalep.Ilce` NOT NULL oldugu icin ilce verilmezse kayit yazilmaz; deger uydurulmaz). Il/ilce eczane katalogundaki yazimiyla saklanir (Istanbul / İstanbul tek satirda toplanir). Ildeki eczanelerden **biri bile** ulasilamazsa (zaman asimi, kapali servis, bozuk yanit) talep kaydedilmez: o eczanenin stogu bilinmedigi icin "karsilanamadi" bilgisi kesin degildir. Talep yazilamazsa arama basarili doner, hata loglanir. `MuadilOner` talep yazmaz.

**Hastanin ayirtmalari (`GET /ayirtmalarim`):** `AyirtmaDurum` tek bir kod ister; istemci kodu bilmiyorsa (oturum kapanmis, baska cihaz) ayirtmalarini bulamaz. Bu yuzden hastanin son 30 gunluk ayirtmalari listelenir. Yalniz REST sunulur: liste bir ekran icin okuma modelidir, makineden makineye is akisinda (SOAP) kod zaten Ayirt yanitindan bilinir; boylece WSDL'e yeni islem eklenmez. Hasta oturumdan cozulur; yakin icin `?hastaId=` ve yetki `dbo.fn_HastaErisimVarMi` (durum sorgusuyla ayni: salt okuma). Sure dolumu burada da calisir (zamanlayici yoktur).

**Talep haritasi:** `GET /talep-haritasi?il=&ilce=` gorunumu okur (il verilmezse en fazla 500 satir, karsilanmayan sayisina gore azalan). Her satirda, o il/ilcedeki konumlu eczanelerin `dbo.Eczane` ortalama konumu `merkezEnlem`/`merkezBoylam` olarak gelir (parametreli sorgu, yeni veri yok); eczanesi olmayan ilcede alanlar yoktur. Yalniz REST sunulur (**Aktif**): harita on yuz icin bir okuma modelidir, bu nedenle SOAP kontratinda karsiligi bilerek yoktur.

Il/ilce karsilastirmasi `Latin1_General_100_CI_AI` collation'iyla yapilir: buyuk-kucuk harf ve Turkce karakter farki yok sayilir (`Istanbul` = `İstanbul`).

Ornek veri `database/08_ornek_veri.sql` ile yuklenir: 6 ilac, 3 eczane (`ECZ-34-001` Istanbul, `ECZ-06-001` Ankara, `ECZ-35-001` Izmir). Manisa'daki `ECZ-45-001..006` eczaneleri `database/18_ilacradar_eczane.sql` ile eklenir. Stok adetleri uydurmadir.

## 5) Kimlik ve yetki

Ayirtma hasta adina yapilan bir islemdir; bu yuzden hasta istemcinin gonderdigi `hastaId`'den degil, **oturum acmis kullanicidan** turetilir. `StokSorgula`, `MuadilOner`, talep haritasi, `/wsdl` ve `/saglik` kimlik istemez.

**Kimlik kaynagi.** Gateway JWT'yi dogrular ve servise `X-Kullanici-Id` (JWT `sub` = `dbo.Kullanici.KullaniciId`) ile `X-Kullanici-Rol` basliklarini ekler; istemcinin gonderdigi ayni adli basliklari her zaman siler. Servis kullaniciyi yalniz `X-Kullanici-Id`'den okur (pozitif tam sayi degilse baslik yok sayilir). Rol basligi yalniz loglanir; yetki kararlari veritabani kurallarina dayanir. Kimlik SOAP mesajinda tasinmaz, ayni HTTP basligidir.

> **Guven siniri:** IlacRadar yalniz gateway'in arkasinda calismalidir. Kimlik basliklarina gateway disindan gelen bir istekte guvenilemez: servis portuna (`RADAR_PORT`, varsayilan 4003) dogrudan erisebilen herkes `X-Kullanici-Id` basligini kendisi yazabilir. Bu port dis aga acilmamali, yalniz gateway'e acik olmalidir (yerel gelistirmede loopback).

**Kurallar** (`Ayirt`, `AyirtmaDurum`, `AyirtmaIptal`; REST ve SOAP ayni):

1. Baslik yok/gecersiz: `401 KIMLIK_YOK` (SOAP'ta `soap:Fault`).
2. `hastaId` verilmediyse islem kullanicinin kendi hastasi (`dbo.Hasta.KullaniciId`) adina yapilir. Kullanici hasta degilse (ornegin doktor) `400 GECERSIZ_ISTEK`.
3. `hastaId` kullanicinin kendi hastasiysa islem yapilir.
4. `hastaId` baska bir hastaysa **yalniz o hastanin yakini** (`dbo.HastaYakin`, `YakinKullaniciId` = kullanici) yetkilidir; degilse `403 YETKISIZ_ISLEM`. `hastaId` bu nedenle yalniz yakin senaryosu icindir ve WSDL'de istege baglidir.
5. Ayirtma, cozumlenen hastaya ait degilse `404 AYIRTMA_BULUNAMADI` doner (baska hastanin ayirtmasinin varligi sizdirilmaz).

**Yakin yetkisi: iliski satiri degil, bayrak.** Yakin servisi (`services/yakin`) yetkileri `dbo.HastaYakin` bayraklariyla ve veritabani fonksiyonlariyla yonetir; IlacRadar ayni fonksiyonlari cagirir, kurali kodda tekrarlamaz:

| Islem | Veritabani kurali | Kimler |
|---|---|---|
| `Ayirt`, `AyirtmaIptal` | `dbo.fn_IlacEklemeYetkisi` (`IlacEklemeYetkisiVarMi`) | hasta, ilac ekleme yetkili yakin, `ADMIN` |
| `AyirtmaDurum` | `dbo.fn_HastaErisimVarMi` | hasta, her yakin, receteyi yazan doktor, `ADMIN` |

**Eczaci islemleri** (`AyirtmaOnayla`, `AyirtmaReddet`, `AyirtmaTeslimEt`, `EczaneAyirtmalari`) hasta adina degil, eczane adina yapilir:

| Adim | Kontrol | Hata |
|---|---|---|
| Kimlik | `X-Kullanici-Id` (gateway JWT'sinden) | `401 KIMLIK_YOK` |
| Rol (erken kontrol) | `X-Kullanici-Rol = ECZACI` | `403 YETKISIZ_ISLEM` |
| Asil karar | `dbo.fn_EczaciEczaneYetkisi(@KullaniciId, ayirtmanin EczaneId'si) = 1`: kullanici aktif ve `ECZACI` rolunde, `dbo.EczaneCalisan`'da o eczane icin `AktifMi = 1` kaydi var | `403 YETKISIZ_ISLEM` |

Pasif (gecmis) `EczaneCalisan` kaydi yetki vermez; `ADMIN` dahil diger roller `0` alir. Ayni eczanenin her aktif eczacisi islem yapabilir. Servis `EczaneCalisan` tablosunu dogrudan sorgulamaz, karari fonksiyon verir (is kurali veritabanindadir). Ayirtma yoksa `404 AYIRTMA_BULUNAMADI`. `EczaneAyirtmalari` ayni fonksiyonu satir bazinda uygular; yetkili eczane yoksa liste bos doner. Yanittaki `hastaId`, teslimde kimlik dogrulamak icindir.

Gerekce: ayirtma, hastanin adina eczaneden ilac ayirmaktir; bu, yakin servisindeki "hastaya ilac ekleme" yetkisinin (`ilacEkler`) en yakin karsiligidir. Dozu "icti" isaretleme (`OnayYetkisiVarMi`) ve yakin yonetimi (`YakinYonetimYetkisiVarMi`) ayirtmayla ilgisizdir. Durum sorgusu salt okuma oldugu icin hasta verisini gorebilen herkese aciktir. Yalniz iliski satiri olan ama ilac ekleme bayragi kapali bir yakin ayirtma acamaz/iptal edemez (`403`), durumunu gorebilir.

| Durum | REST | SOAP (`soap:Fault`, HTTP 500) |
|---|---|---|
| Kimlik yok | `401 KIMLIK_YOK` | `KIMLIK_YOK` |
| Baska hasta, yetkisiz | `403 YETKISIZ_ISLEM` | `YETKISIZ_ISLEM` |
| Kullanici hasta degil, `hastaId` yok | `400 GECERSIZ_ISTEK` | `GECERSIZ_ISTEK` |

SOAP 1.1 geregi `soap:Fault` HTTP 500 ile doner; ayirt edici deger `IlacRadarHata.kod` alanidir. Servis, veritabaninda `eilac_app` ile yalniz mevcut `SELECT`/`EXECUTE` yetkilerini kullanir; yeni yetki gerekmez.

## 6) Gateway uzerinden kullanim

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

Girisin yaniti `hastaId` icermez ve gerekmez: IlacRadar hastayi gateway'in ekledigi kimlikten kendisi bulur (bkz. 5). Ayse `KullaniciId=2`, `HastaId=1`; Elif `KullaniciId=5`, `HastaId=2`; Mehmet (`KullaniciId=3`) Ayse'nin yakinidir. Yakin olarak islem icin `hastaId` verilir.

### Ornek istekler ve beklenen yanitlar

Asagida `G=http://localhost:8090` ve `H="Authorization: Bearer $TOKEN"` kullanilmistir. Glifor barkodu `8699569090717`'dir (TITCK listesiyle uyumlu; `database/08_ornek_veri.sql`).

**Stok sorgula** (`200`): ildeki eczaneler, stoku olanlar once; `enlem`/`boylam` verilirse `mesafeKm` dolar. Her eczane kaydinda katalogda varsa eczanenin kendi `enlem`/`boylam` alani da gelir (harita icin; istek parametrelerinden bagimsizdir).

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
{"talepler":[{"il":"...","ilce":"...","ilacId":1,"ilacAd":"Glifor 1000 mg","etkenMadde":"Metformin","talepSayisi":1,"karsilanmayanSayisi":1,"sonTalepZamani":"2026-12-22T12:23:46Z","merkezEnlem":40.9869,"merkezBoylam":29.0256}]}
```

**Ayirt** (`201`): ayirtma `BEKLIYOR` durumunda, 60 dk gecerli. `hastaId` verilmezse kullanicinin kendi hastasi adina acilir; asagidaki ornek `hastaId` olmadan calisir.

```bash
curl -s -H "$H" -X POST "$G/api/ilacradar/ayirt" -H "Content-Type: application/json" \
  -d '{"barkod":"8699569090717","eczaneKodu":"ECZ-06-001","adet":1}'
```

```json
{"ayirtmaKodu":"AYR-63E3D094","durum":"BEKLIYOR","eczaneKodu":"ECZ-06-001","barkod":"8699569090717","adet":1,
 "baslangicZamani":"2026-12-22T12:23:46Z","bitisZamani":"2026-12-22T13:23:46Z","sureDakika":60}
```

**Ayirtma durumu** (`200`) ve **iptal** (`200`); `{kod}` ayirtma kodudur:

```bash
curl -s -H "$H" "$G/api/ilacradar/ayirt/AYR-63E3D094"
# {"ayirtmaKodu":"AYR-63E3D094","durum":"BEKLIYOR",...,"kalanDakika":60}
curl -s -H "$H" -X POST "$G/api/ilacradar/ayirt/AYR-63E3D094/iptal" -H "Content-Type: application/json" -d '{}'
# {"ayirtmaKodu":"AYR-63E3D094","durum":"IPTAL"}
```

Iptal edilmis (veya suresi dolmus) ayirtma tekrar iptal edilirse `409` ve `kod: AYIRTMA_DURUMU_UYGUN_DEGIL` doner. Olmayan veya baska hastaya ait ayirtma `404` (`AYIRTMA_BULUNAMADI`) verir.

**Baska hasta adina** (`hastaId` verilirse). Yakin (Mehmet'in token'i, `$HY`) Ayse adina ayirir: `201`. Yakin olmayan (Ayse'nin token'i ile Elif'in `hastaId`'si) `403`:

```bash
curl -s -H "Authorization: Bearer $HY" -X POST "$G/api/ilacradar/ayirt" -H "Content-Type: application/json" \
  -d '{"barkod":"8699569090717","eczaneKodu":"ECZ-06-001","hastaId":1}'      # 201, yakin
curl -s -H "$H" -X POST "$G/api/ilacradar/ayirt" -H "Content-Type: application/json" \
  -d '{"barkod":"8699569090717","eczaneKodu":"ECZ-06-001","hastaId":2}'      # 403
```

```json
{"timestamp":"...","path":"/ayirt","status":403,"error":"Forbidden","kod":"YETKISIZ_ISLEM","mesaj":"Bu hasta adina islem yapma yetkiniz yok.","requestId":"..."}
```

Hasta olmayan bir kullanici `hastaId` vermezse `400` (`GECERSIZ_ISTEK`) alir.

**Eczaci akisi** (Manisa ornek verisi; `$E` = `eczaci@eilac.local` token'i, rol `ECZACI`, `ECZ-45-001`'de aktif; `$H` = Ayse). Ayse `ECZ-45-001`'den ayirtir, eczaci listeler, onaylar, teslim eder:

```bash
curl -s -H "$H" -X POST "$G/api/ilacradar/ayirt" -H "Content-Type: application/json" \
  -d '{"barkod":"8699514010103","eczaneKodu":"ECZ-45-001","adet":1}'        # 201, AYR-86739BEE BEKLIYOR
curl -s -H "Authorization: Bearer $E" "$G/api/ilacradar/eczane/ayirtmalar"   # 200
# {"ayirtmalar":[{"ayirtmaKodu":"AYR-86739BEE","durum":"BEKLIYOR","eczaneKodu":"ECZ-45-001","barkod":"8699514010103",
#   "ilacAd":"Parol 500 mg","adet":1,"hastaId":1,"baslangicZamani":"...","bitisZamani":"...","kalanDakika":60}]}
curl -s -H "Authorization: Bearer $E" -X POST "$G/api/ilacradar/ayirt/AYR-86739BEE/teslim"   # 409 AYIRTMA_DURUMU_UYGUN_DEGIL (once onay)
curl -s -H "Authorization: Bearer $E" -X POST "$G/api/ilacradar/ayirt/AYR-86739BEE/onayla"   # {"ayirtmaKodu":"AYR-86739BEE","durum":"ONAYLANDI"}
curl -s -H "Authorization: Bearer $E" -X POST "$G/api/ilacradar/ayirt/AYR-86739BEE/teslim"   # {"ayirtmaKodu":"AYR-86739BEE","durum":"TESLIM_EDILDI","stokHareketiYazildi":false}
curl -s -H "Authorization: Bearer $E" -X POST "$G/api/ilacradar/ayirt/AYR-86739BEE/reddet"   # red: yalniz BEKLIYOR/ONAYLANDI -> IPTAL
```

Baska eczanenin (`ECZ-45-002`) ayirtmasi icin hem `eczaci@eilac.local` (orada yalniz pasif/gecmis kaydi var) hem `eczaci2@eilac.local` (kaydi yok) `403 YETKISIZ_ISLEM` alir; `GET /eczane/ayirtmalar` ve onay/red/teslim uclari `HASTA` rolunde `403` verir.

**SOAP** (ayni token, `Content-Type: text/xml`): `POST $G/api/ilacradar/soap`; govde ve islemler icin servis README'sine bakin.

### Kimlik dogrulama ve acik uclar

| Cagri | Token yok | Gecerli token |
|---|---|---|
| `GET /api/ilacradar/wsdl` | `200` (herkese acik) | `200` |
| `GET /api/ilacradar/saglik` | `200` (herkese acik) | `200` |
| `/api/ilacradar/stok`, `/muadil`, `/talep-haritasi`, `/ayirt`, `/ayirtmalarim`, `/ayirt/{kod}`, `/ayirt/{kod}/iptal`, `/eczane/ayirtmalar`, `/ayirt/{kod}/onayla`, `/reddet`, `/teslim`, `/soap` | `401` | `200`/`201` (eczaci uclari yalniz ECZACI rolune, aksi `403`) |
| Bozuk/yanlis token | `401` | - |

Hata yanitlari servisin JSON formatindadir (`kod`, `mesaj`, `requestId`): ornegin gecersiz barkod `400` (`GECERSIZ_BARKOD`), yetersiz stok `409` (`STOK_YOK`), hedef eczane servisine ulasilamayan ayirtma `503` (`ECZANE_ERISILEMEZ`), baska hasta adina yetkisiz islem `403` (`YETKISIZ_ISLEM`). Olmayan hasta icin `404` (`HASTA_BULUNAMADI`) yalniz her hasta adina islem yapabilen `ADMIN`'e doner; digerleri `403` alir.

### Gozlem

- Eczaci akisi gateway uzerinden denendi (`GATEWAY_PORT=8090`, `npm run dagitik`): onay, teslim, `ECZ-45-002` ayirtmasinda iki eczaci icin `403`, hasta rolunde `403`, yanlis sirada `409`. `ECZ-45-002` servisi kapatilip stoksuz ilacla (Glifor, Manisa) arama yapildiginda 5 eczane doner, `dbo.IlacTalep`'e satir yazilmaz.
- Kimlik gateway basliklarindan okunur: istemci `X-Kullanici-Id` gonderse bile gateway bunu JWT'deki degerle degistirir (denendi: Ayse'nin token'i ve sahte `X-Kullanici-Id: 5` ile Elif adina ayirma `403` verdi). Servis portu dogrudan erisilebilirse bu koruma yoktur (bkz. 5, guven siniri).
- Gateway yanitlarinda `X-Correlation-Id` bir kez doner. Servis ayni basligi yazsa da gateway, yanit gonderilmeden once basligi tek degere indirir.

### On yuz ekranlari

Vue istemcisi (`frontend/`) bu uclari gateway uzerinden kullanir (`frontend/src/api/radar.js`). Harita Leaflet + OpenStreetMap (anahtarsiz) ile cizilir; harita karolari internetten gelir.

| Ekran | Aciklama | Durum |
|---|---|---|
| Eczane haritasi (Ilac > Stok sor > Liste/Harita) | Stoklu eczaneler yesil, stoksuzlar kirmizi, nobetci eczanenin cevresi turuncu; isaretciye tiklayinca ad, adet, guven skoru ve "Ayirt". Listede konumu olmayan eczane haritada yer almaz | **Aktif** |
| Ayirtmalarim (`/ayirtmalarim`) | `GET /ayirtmalarim` ile son 30 gunluk ayirtmalar, durum rozeti, kalan sure, iptal | **Aktif** |
| Eczaci paneli (`/eczaci`, yalniz ECZACI rolu, alt menude yalniz eczaciya gorunur) | Eczanenin acik ayirtmalari; Onayla / Reddet / Teslim et; 403/409 icin Turkce hata mesaji | **Aktif** |
| Talep haritasi (eczaci panelinde sekme) | Il secimine gore ilce/ilac tablosu ve ilce bazli daire haritasi (`merkezEnlem`/`merkezBoylam`) | **Aktif** |

Alt menu rol degisikliginde yenilenir. Hasta olmayan roller (doktor vb.) `GET /ayirtmalarim` icin `400 GECERSIZ_ISTEK` alir; ekran bunu servis mesajiyla gosterir.

## 7) Dagitik mimari: Yayinla - Bul - Baglan

Stok verisinin sahibi eczane oldugu icin (bkz. 2) her eczane ayri bir SOAP stok servisi calistirir. IlacRadar bu servisleri bir **kayit defterinden** (registry) bulur ve anlik stok icin SOAP ile baglanir. Durum: **Aktif** (`RADAR_STOK_KAYNAGI=uzak`); varsayilan hala yerel ornek veridir (`data/stoklar.json`), boylece eczane servisleri calismadan da gelistirme ve test yapilabilir.

```
 YAYINLA                         BUL                              BAGLAN
 +--------------------+  POST /yayinla, /canlilik  +-------------------+
 | Eczane stok servisi| -------------------------> |  Kayit defteri    |
 | ECZ-34-001 :4101   |   (eczaneKodu, il, ilce,   |  (registry) :4100 |
 | ECZ-06-001 :4102   |    SOAP adresi; 5 sn'de    |  bellekte, sure   |
 | ECZ-35-001 :4103   |    bir canlilik)           |  dolumu 15 sn     |
 +--------------------+                            +-------------------+
          ^                                                   ^
          | SOAP StokSorgula(barkod) -> adet                  | GET /bul?il=...
          | (paralel, zaman asimli, X-Correlation-Id)         |
          |                      +----------------------------+
          |                      |
 +--------+----------------------+--+   REST/SOAP   +---------+   JWT   +----------+
 | IlacRadar = broker :4003          | <------------ | Gateway | <------ | Frontend |
 | stokKaynagi.js (uzak kaynak)      |               | :8080   |         +----------+
 | siralama, ayirtma, kimlik (ayni)  |
 +-----------------------------------+
```

Kontratlar (contract-first):
- Eczane stok servisi: `services/ilac-radar/wsdl/eczane-stok.wsdl` (`StokSorgula(barkod) -> adet`, hata `EczaneStokHata`).
- Kayit defteri: `services/ilac-radar/openapi/kayit-defteri.yaml` (`POST /yayinla`, `POST /canlilik`, `POST /kaldir`, `GET /bul`).

Akis:
1. **Yayinla:** eczane servisi acilista kendini kayit defterine yayinlar (`eczaneKodu`, `il`, `ilce`, SOAP adresi) ve her `CANLILIK_ARALIGI_SN` (varsayilan 5) saniyede canlilik bildirir. Kayit defteri kaydi unutmussa (404) servis yeniden yayinlar; kayit defteri kapaliyken servis calismaya devam eder, ayni hatayi tekrar tekrar loglamaz.
2. **Bul:** broker, il icin `GET /bul?il=` ile sure dolmamis eczane servislerini ceker. Il karsilastirmasi buyuk-kucuk harf ve Turkce karakterden bagimsizdir (`Izmir` = `İzmir`). Hangi eczanelerin sorulacagini merkezi katalog (`dbo.Eczane`) belirler; kayit defterindeki ama katalogda olmayan servis yok sayilir.
3. **Baglan:** her eczane servisine (ve her barkoda) paralel SOAP `StokSorgula` cagrisi yapilir (zaman asimi `ECZANE_ZAMAN_ASIMI_MS`, varsayilan 2000). `X-Correlation-Id` eczane servisine aktarilir; tek bir istek brokerdan eczaneye kadar ayni kimlikle izlenir. Yanit kontrata uymuyorsa (yanlis eczane, negatif adet) eczane guvenilmez sayilir.

Hata davranisi:

| Durum | Davranis |
|---|---|
| Aramada (`StokSorgula`, `MuadilOner`) eczane servisi kapali, zaman asimi, bozuk yanit | Eczane **atlanir** ve `eczane_atlandi` olayiyla loglanir; arama doner. Atlanan eczane sonucta yer almaz (stok 0 gibi gosterilmez). |
| Ayni ildeki eczanelerden biri veya tumu ulasilamaz | Ulasilabilenler (yoksa bos liste) doner; **karsilanamayan talep kaydedilmez** (ulasilamayan eczanenin stogu bilinmedigi icin "stok yok" bilgisi kesin degildir). |
| `Ayirt`'ta hedef eczane servisi ulasilamaz veya kayit defterinde yok | `ECZANE_ERISILEMEZ`: REST 503, SOAP `soap:Server`. Ayirtma acilmaz; "stok yok" (`STOK_YOK`, 409) denmez. |
| Kayit defterine ulasilamaz | Eczane servisleri bulunamayacagi icin arama da, ayirtma da `ECZANE_ERISILEMEZ` (503) doner: bos sonuc, "bu ilde eczane yok" gibi yanlis okunmasin diye. |

Degismeyenler: siralama (`eczaneSirala`), kullanilabilir stok hesabi (eczane stogu - aktif ayirtmalar), ayirtma kurallari ve kimlik/yetki aynen `radar.js` / `depo.js`'tedir. Ayirtmada eczane stogu transaction'dan **once** sorulur; uzak cagri veritabani kilidi tutarken beklemez.

Neden kayit defteri durumludur? Servis kaydi bir "kim su an ayakta" bilgisidir ve dogasi geregi gecicidir. Bu yuzden **bilerek bellekte** tutulur ve veritabanina yazilmaz: kayitlar sure dolumuyla duser, her eczane servisi canlilik turunda kendini yeniden yayinladigi icin kayit defteri yeniden basladiginda kendiliginden dolar. Kalici veri (ayirtma, talep) hala veritabanindadir; durumsuzluk ilkesi IlacRadar servisi (broker) icin gecerlidir ve korunur: broker istekler arasi durum tutmaz, her aramada kayit defterine sorar. Kayit defteri tek ornek calisir (yuksek erisilebilirlik hedefi degil); kapanirsa yukaridaki 503 davranisi gecerlidir.

Guven siniri: kayit defteri ve eczane servisleri kimlik dogrulamasi yapmaz ve varsayilan olarak yalniz `127.0.0.1`'de dinler (`KAYIT_HOST`, `ECZANE_HOST`, `RADAR_HOST` ile degistirilir). Kayit defterine yayin yapabilen biri brokerin baglanacagi adresi belirleyebilir (broker bu adrese stok sorgusu gonderir); bu yuzden yalniz guvenilen agda calistirilmalidir. Kayit adresi `http(s)` olmali, kullanici bilgisi icermemelidir.

Calistirma (hepsi birlikte):

```bash
cd services/ilac-radar && npm run dagitik
```

Kayit defteri (4100), dokuz eczane servisi (4101-4103 Istanbul/Ankara/Izmir; 4104-4109 Manisa `ECZ-45-001..006`) ve broker olarak IlacRadar (4003, `RADAR_STOK_KAYNAGI=uzak`) baslar; gateway route'u degismez (`ILACRADAR_URL` ayni). Ayri ayri: `node src/kayit/index.js` (`KAYIT_PORT`, `KAYIT_OMUR_SN`), `node src/eczane/index.js` (`ECZANE_KODU`, `ECZANE_PORT`, `ECZANE_IL`, `ECZANE_ILCE`, `REGISTRY_URL`). Eczane servisi il/ilceyi merkezi veritabanindan okumaz (gevsek bagimlilik); degerler `dbo.Eczane`'deki yazimla ayni verilmelidir.

Canli deneme (gateway uzerinden, Ayse'nin JWT'siyle): `GET /api/ilacradar/stok?barkod=8699525095015&il=Istanbul` Moda Eczanesi icin `adet: 6` doner; `ECZ-34-001` servisi kapatilinca Istanbul sonucu bos doner ve broker logunda `eczane_atlandi` gorulur, Izmir etkilenmez; ayni eczaneye `POST /ayirt` `503 ECZANE_ERISILEMEZ` verir. Kayit kapanan servis icin ~15 sn sonra (sure dolumu) kayit defterinden de duser.

## 8) Planned: ek kapsam

Asagidakiler henuz yazilmadi (ayirtma, iptal, eczaci onayi/red/teslim, sure dolumu, karsilanmayan talep, talep haritasi ve dagitik stok sorgusu **Aktif**, bkz. 3, 4 ve 7):

- **Broker'da uzaklik/nobet/guven ile eczane secimi:** broker bugun il'deki tum eczanelere sorar ve `eczaneSirala` ile siralar; kayit defteri konum bilgisi tasimaz, uzaklik katalogdan (`dbo.Eczane`) gelir.
- **Teslimin eczane stokuna yansimasi:** teslim edilen adet eczane servisinin stogundan dusulmez (bkz. 3, bilinen sinir). Eczane servisine bildirim kontrati henuz yok.
- **`ReceteKalemId` baglama:** `Ayirt` istegi recete kalemi almaz; teslimde stok defteri hareketi yalniz kalem baska bir akisla baglanmissa yazilir.
- **"Gelince haber ver"** (`dbo.StokHaberVer`): stok gelince hastaya bildirim.
