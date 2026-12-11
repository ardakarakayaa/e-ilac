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

Kullanilabilir stok = eczane stogu - aktif ayirtmalarin (`BEKLIYOR`/`ONAYLANDI`, suresi dolmamis) toplam adedi. Ayirtmalar ve stok kontrolu ayni transaction'da `UPDLOCK, HOLDLOCK` ile kilitlendigi icin es zamanli istekler stogu asamaz. Ayirtmalara yalniz sahibi (`hastaId`) erisir; baska hastanin ayirtmasi `AYIRTMA_BULUNAMADI` doner.

Hata durumlari: gecersiz barkod/istek (400, `soap:Client`), ilac/eczane/hasta/ayirtma yok (404), yetersiz stok ve uygun olmayan durum (409), veritabani yok (503, `soap:Server`). Bkz. servis README'sindeki hata tablosu.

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

## 5) Planned: dagitik yapi ve ek kapsam

Hicbiri henuz yazilmadi:

- **Eczane basina SOAP servis saglayici:** her eczane ayri bir servis olarak kendi stokunu sunar; registry'ye kendini yayinlar.
- **Broker:** uygun eczaneleri registry'den bulur (mesafe, nobet, guven skoru) ve SOAP ile baglanir. Siralama kurali bugun `src/is/radar.js` icindeki `eczaneSirala` ile yerel olarak uygulanir.
- **Eczaci onayli ayirtma:** `BEKLIYOR -> ONAYLANDI -> ...` gecisleri (bkz. 3).
- **"Gelince haber ver"** (`dbo.StokHaberVer`) ve **karsilanmayan talep haritasi** (`dbo.IlacTalep`, `dbo.vw_KarsilanmayanTalepHaritasi`).
