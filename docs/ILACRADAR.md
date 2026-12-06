# IlacRadar

Anlik eczane stogu, ayirtma ve muadil onerisi servisi. Sahibi: Burak. Kod ve calistirma: [services/ilac-radar/README.md](../services/ilac-radar/README.md). Kontrat: `services/ilac-radar/wsdl/ilacradar.wsdl`.

> Durum etiketleri: **Aktif** = bu repoda calisiyor, **Gecici** = bu surumde var, sonraki PR'da degisecek, **Planned** = henuz yazilmadi.

## 1) Mimari

```
Vue (frontend) -> Gateway (Spring Boot, /api/ilacradar/**) -> IlacRadar servisi (:4003)
                                                                 |- REST adaptoru  (GET /stok, POST /ayirt, GET /muadil)
                                                                 |- SOAP adaptoru  (POST /soap, WSDL: GET /wsdl)
                                                                 |       \  her ikisi ayni is katmanini cagirir
                                                                 |- Is katmani     (src/is/radar.js, ortak hata turleri)
                                                                 '- Veri erisimi   (src/veri/depo.js)  <- tek degisecek modul
```

- **Contract-first:** once WSDL, sonra kod. Islemler `StokSorgula`, `Ayirt`, `MuadilOner`; listeler `complexType` (Eczane, Muadil), JSON string degil.
- **Iki binding, tek mantik:** SOAP ve REST adaptorleri yalniz donusum yapar; dogrulama, siralama ve ayirtma kurallari tek yerde (`src/is/radar.js`). Hata eslemesi ortak hata turlerinden: SOAP'ta `soap:Fault`, REST'te HTTP durum kodu.
- **Gevsek bagimlilik:** servis baska servisin ic yapisina bagli degildir; gateway yalniz HTTP/SOAP kontratini gorur.
- **Durumsuzluk:** istekler arasi durum bellekte tutulmasi gerekmez; kalici veri (ayirtma) veritabanindadir. Bu surumdeki bellek kullanimi **Gecici**'dir (bkz. 4).

## 2) Tasarim karari: stok verisinin sahibi eczane servisidir

Stok bilgisi merkezi veritabaninda (ornegin bir `EczaneStok` tablosunda) tutulmaz. Her eczane kendi stok verisinin sahibidir ve stok **anlik olarak eczanenin kendi servisinden** sorgulanir.

Gerekce:
- Merkezi/toplu stok yaklasimi (e-Nabiz'daki gibi) eczane stogunu gecikmeli, cogu zaman bir onceki gunun verisiyle gosterir. Hasta eczaneye gittiginde ilac olmayabilir. Ayirtmanin amaci tam bunu onlemektir.
- Stok dakikalar icinde degisir; merkezde kopyasini tutmak surekli senkronizasyon ve tutarsizlik riski getirir.
- Veri sahipligi eczanede kalir: eczane stogunu kendi sistemiyle yonetir, merkez yalniz kontrat uzerinden sorar (gevsek bagimlilik).

Sonuc: `database/` icinde eczane stogu tablosu **yoktur ve eklenmesi planlanmaz**. Merkezi veritabani yalniz `dbo.Eczane` (katalog), `dbo.IlacAyirtma`, `dbo.IlacTalep`, `dbo.StokHaberVer` gibi IlacRadar'in kendi kayitlarini tutar.

Bu PR'da eczane servisleri henuz ayri degildir: stok, **eczane kodu -> barkod -> adet** biciminde ayrilmis ornek veridir (`data/stoklar.json`). `src/veri/depo.js` stogu yalniz `stokAdedi(eczaneKodu, barkod)` ile verir; eczane servisleri geldiginde bu fonksiyon eczane servisine SOAP cagrisi yapacak sekilde degisir.

## 3) Ayirtma akisi

Durumlar (`dbo.IlacAyirtma.Durum`): `BEKLIYOR -> ONAYLANDI -> TESLIM_EDILDI` ya da `SURESI_DOLDU` / `IPTAL`. Sure en fazla 60 dakikadir (`CK_IlacAyirtma_Sure`).

| Adim | Durum |
|---|---|
| Hasta `StokSorgula` ile eczaneleri gorur, yoksa `MuadilOner` ile ayni etken maddeli ilacin stokunu arar | **Aktif** |
| `Ayirt`: stok kontrol edilir, ayirtma `BEKLIYOR` durumunda acilir, bitis = baslangic + 60 dk, ayirtma kodu doner | **Aktif** (kayit **Gecici**: bellekte) |
| Eczaci ayirtmayi onaylar (`ONAYLANDI`) | **Planned** |
| Teslim (`TESLIM_EDILDI`), sure dolumu (`SURESI_DOLDU`), iptal (`IPTAL`) | **Planned** |

Hata durumlari: gecersiz barkod / istek (400, `soap:Client`), ilac veya eczane yok (404), yetersiz stok (409). Bkz. servis README'sindeki hata tablosu.

## 4) Gecici parcalar ve veritabanina gecis (sonraki PR)

Veri erisimi yalniz `src/veri/depo.js` icindedir. Sonraki PR'da yalniz bu modul degisir:

| Islev | Simdi (**Gecici**) | Sonra |
|---|---|---|
| Ilac, etken madde | `data/ilaclar.json` | `dbo.Ilac`, `dbo.EtkenMadde` |
| Muadil | ayni etken maddeli ornek kayitlar | `dbo.fn_MuadilIlaclar` (kural DB'de, kodda tekrarlanmaz) |
| Eczane | `data/eczaneler.json` | `dbo.Eczane` |
| Ayirtma | bellekte; surec kapaninca kaybolur. Gecici - sonraki PR'da `dbo.IlacAyirtma`'ya tasinacak | `dbo.IlacAyirtma` (SP/UDF ile, `rol_uygulama` yetkili login) |
| Stok | `data/stoklar.json` | eczane servislerinden anlik sorgu (bkz. 2) |

Ornek veri `database/08_ornek_veri.sql` ile uyumludur: ayni 6 ilac, ayni 3 eczane (`ECZ-34-001` Istanbul, `ECZ-06-001` Ankara, `ECZ-35-001` Izmir). Stok adetleri uydurmadir.

## 5) Planned: dagitik yapi ve ek kapsam

Hicbiri henuz yazilmadi:

- **Eczane basina SOAP servis saglayici:** her eczane ayri bir servis olarak kendi stokunu sunar; registry'ye kendini yayinlar.
- **Broker:** uygun eczaneleri registry'den bulur (mesafe, nobet, guven skoru) ve SOAP ile baglanir. Siralama kurali bugun `src/is/radar.js` icindeki `eczaneSirala` ile yerel olarak uygulanir.
- **Eczaci onayli ayirtma:** `BEKLIYOR -> ONAYLANDI -> ...` gecisleri (bkz. 3).
- **"Gelince haber ver"** (`dbo.StokHaberVer`) ve **karsilanmayan talep haritasi** (`dbo.IlacTalep`, `dbo.vw_KarsilanmayanTalepHaritasi`).
