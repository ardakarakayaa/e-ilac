# Servis Kontratlari

Bu dokuman contract-first calisma modelinde servisler arasi teknik sozlesmeleri ozetler.

## Servis Matrisi

| Servis | Protokol | Kontrat | Gateway Yolu | Durum |
|---|---|---|---|---|
| Gateway API | REST/JSON + JWT | `docs/kontratlar/gateway-openapi.yaml` | `/api/**` | Aktif |
| İstemci hasta listesi | REST/JSON + JWT | `docs/kontratlar/gateway-openapi.yaml` | `GET /api/auth/hastalar` | Aktif; `dbo.fn_KullaniciHastalari` |
| Randevu listesi | REST/JSON + JWT | `docs/kontratlar/gateway-openapi.yaml` | `GET /api/randevular?hastaId=` | Aktif; `dbo.vw_Randevular` (`dbo.Randevu` + `dbo.Recete.KontrolTarihi`), MHRS bağlantısı `mhrsUrl` |
| Randevu kaydı ve iptali | REST/JSON + JWT | `docs/kontratlar/gateway-openapi.yaml` | `POST /api/randevular`, `POST /api/randevular/{randevuId}/iptal` | Aktif; `dbo.sp_RandevuEkle`, `dbo.sp_RandevuIptal`. Hasta, onay yetkili yakın, hastaya reçete yazmış doktor, ADMIN |
| Doz Servisi | gRPC | `proto/doz.proto` | `/api/doz/**` | Aktif |
| Prospektus Servisi | HTTP/JSON | `docs/kontratlar/gateway-openapi.yaml` | `/api/prospektus/**` | Aktif |
| Takip Servisi (raporlu ilac, kontrol, doktor paneli, vital olcum, bildirim kutusu) | HTTP/JSON | `docs/kontratlar/gateway-openapi.yaml` | `/api/takip/**` | Aktif |
| KPI raporu (Takip Servisi, veri ambari) | HTTP/JSON | `docs/kontratlar/gateway-openapi.yaml` | `/api/raporlar/**` | Aktif; ADMIN ve DOKTOR |
| Yakin Servisi (yasli yakini onay ve yetki matrisi) | HTTP/JSON | `docs/kontratlar/gateway-openapi.yaml` | `/api/yakin/**` | Aktif |
| Asi Servisi (cocuk asi takvimi 2026, ebeveyn takibi) | HTTP/JSON | `docs/kontratlar/gateway-openapi.yaml` | `/api/asi/**` | Aktif |
| Ilac Tanima Servisi (barkod / karekod / fotograf + AI prospektus ozeti) | HTTP/JSON | `docs/kontratlar/gateway-openapi.yaml` | `/api/ilac-tanima/**` | Aktif |
| IlacRadar | SOAP 1.1/WSDL + REST/JSON | `services/ilac-radar/wsdl/ilacradar.wsdl`, `docs/kontratlar/gateway-openapi.yaml` | `/api/ilacradar/**` | Aktif |
| OpenFDA | HTTPS/JSON | `https://open.fda.gov/apis/` | `/api/dis/openfda/**` | Aktif |

## Doz Servisi Islemleri (gRPC, `proto/doz.proto`)

| gRPC | REST (gateway) | SQL | Not |
|---|---|---|---|
| `Ping` | `GET /api/doz/saglik` | - | `hazir` / `veritabani-yok` |
| `DozAlindi` | `POST /api/doz/{dozId}/alindi` | `dbo.sp_DozAlimKaydet` | Tolerans 30 dk; gec dozda sonraki dozlar `MinDozAraligiDk`'ya gore zincirleme kaydirilir |
| `DozErtele` | `POST /api/doz/{dozId}/ertele` | `dbo.sp_DozErtele` | 5-120 dk; doz saatine <= 60 dk; toplam <= 120 dk; sonraki dozu gecemez |
| `BugunkuDozlar` | `GET /api/doz/hasta/{hastaId}/bugun` | `dbo.vw_BugunkuDozlar` | Erisim `dbo.fn_HastaErisimVarMi` |
| `DozGecmisi` | `GET /api/doz/hasta/{hastaId}/gecmis?gun=` | `dbo.fn_HastaDozGecmisi` | `gun` 1-90 (varsayilan 30) |
| `UyarilariCalistir` | `POST /api/doz/uyarilar/calistir` (ADMIN) | `dbo.sp_DozHatirlatmalariUret`, `dbo.sp_KacirilanDozlariIsle` | Servis bunu her dakika kendisi calistirir (`DOZ_ZAMANLAYICI_SN`) |

gRPC durum -> HTTP: `INVALID_ARGUMENT`/`FAILED_PRECONDITION` 400, `PERMISSION_DENIED` 403, `NOT_FOUND` 404, `ABORTED` 409, `UNAVAILABLE` 503, `DEADLINE_EXCEEDED` 504.
Zaman alanlari ofsetsiz yerel ISO-8601 metindir (`2026-12-01T08:00:00`, Europe/Istanbul). Korelasyon kimligi gRPC'ye `x-correlation-id` metadata'si olarak iletilir.

## Takip Servisi Islemleri (HTTP/JSON, `/api/takip/**`)

| REST | SQL | Yetki |
|---|---|---|
| `GET /api/takip/hasta/{hastaId}/raporlu-ilaclar` | `dbo.fn_RaporluIlacTakip` | Hasta, yakin, receteyi yazan doktor, ADMIN |
| `PUT /api/takip/recete/{receteId}/kontrol` | `dbo.sp_ReceteKontrolGuncelle` | Doktor/ADMIN veya hasta/onay yetkili yakin |
| `POST /api/takip/recete/{receteId}/rapor-uzat` | `dbo.sp_RaporUzat` | Receteyi yazan doktor veya ADMIN |
| `GET /api/takip/doktor/hastalar` | `dbo.fn_DoktorRaporluHastalar` | DOKTOR |
| `GET /api/takip/bildirimler`, `POST .../okundu` | `dbo.Bildirim` | Token sahibi |
| `POST /api/takip/yonetim/bildirim-uret` | `dbo.sp_RaporKontrolBildirimleriUret` | ADMIN (gateway + servis) |
| `GET /api/takip/hasta/{hastaId}/vitaller?tur=&gun=` | `dbo.fn_HastaVitalOzet`, `dbo.VitalOlcum` | Hasta, yakin, hastanin doktoru, ADMIN |
| `POST /api/takip/hasta/{hastaId}/vitaller` | `dbo.sp_VitalOlcumKaydet` | Hasta, yakin, ADMIN (doktor yalniz okur). Kritikse VITAL bildirimi |
| `GET /api/raporlar/kpi?ay=` | `dw.vw_KpiPanosu`, `dw.vw_AylikKpi`, `dbo.fn_KpiDurumu` | ADMIN, DOKTOR (gateway + servis) |
| `POST /api/raporlar/kpi/yenile` | `dbo.sp_KpiYenile` -> `dw.sp_EtlCalistir` | ADMIN (gateway + servis) |
| `GET /api/raporlar/olap` | `dbo.sp_OlapKupuOku` / SSAS `EIlacOLAP` | ADMIN, DOKTOR (gateway + servis) |

Hata kodlari: `GECERSIZ_ISTEK` 400, `KIMLIK_YOK` 401, `YETKI_YOK` 403, `HASTA_BULUNAMADI`/`RECETE_BULUNAMADI`/`BILDIRIM_BULUNAMADI` 404, `KURAL_IHLALI` 409, `SUNUCU_HATASI` 500, `VERITABANI_YOK` 503. Govde IlacRadar ile ayni bicimdedir.

## Yakin Servisi Islemleri (HTTP/JSON, `/api/yakin/**`)

| REST | SQL | Yetki |
|---|---|---|
| `GET /api/yakin/hastalarim` | `dbo.fn_YakinYetkiMatrisi`, `dbo.vw_BugunkuDozlar` | Token sahibi (kendisi + yakini oldugu hastalar) |
| `GET /api/yakin/hasta/{hastaId}/durum?gun=` | `dbo.vw_BugunkuDozlar`, `dbo.fn_HastaDozGecmisi`, `dbo.fn_OnayYetkisiVarMi` | `dbo.fn_HastaErisimVarMi`; `gun` 1-30 (varsayilan 7) |
| `GET /api/yakin/hasta/{hastaId}/yakinlar` | `dbo.fn_YakinYetkiMatrisi` | `dbo.fn_HastaErisimVarMi` (yonetemeyen baskalarinin e-postasini maskeli gorur) |
| `POST /api/yakin/hasta/{hastaId}/yakinlar` | `dbo.sp_HastaYakinEkle` | Hasta, yonetici yakin (veli/vasi), ADMIN |
| `PATCH` / `DELETE /api/yakin/hasta/{hastaId}/yakinlar/{yakinKullaniciId}` | `dbo.sp_HastaYakinGuncelle`, `dbo.sp_HastaYakinKaldir` | Ayni; yakin kendini listeden cikarabilir |
| `PUT /api/yakin/hasta/{hastaId}/onay-modu` | `dbo.sp_HastaOnayModuGuncelle` | Ayni |
| `GET` / `POST /api/yakin/hasta/{hastaId}/ilaclar` | `dbo.sp_KendiIlacimiEkle`, `dbo.sp_DozPlaniOlustur` | POST: hasta, ilac ekleme yetkili yakin, ADMIN |
| `DELETE /api/yakin/hasta/{hastaId}/ilaclar/{receteKalemId}` | `dbo.sp_IlacKaydiniKaldir` | hasta, ilac ekleme yetkili yakin, ADMIN |

Yetki matrisi kolonlari: `dozOnay` (EVET / HAYIR / GECIKMEDE - onay moduna gore), `gorur`, `ilacEkler`, `yakinYonetir`, `bildirimAlir`.
Hesabi olmayan hasta (cocuk, bakima muhtac yasli) yalniz `YAKIN` onay modunda olabilir ve en az bir yonetici yakini (veli) kalmalidir.
Hata kodlari: `GECERSIZ_ISTEK` 400, `KIMLIK_YOK` 401, `YETKI_YOK` 403, `HASTA_BULUNAMADI`/`YAKIN_BULUNAMADI`/`KULLANICI_BULUNAMADI`/`ILAC_BULUNAMADI` 404, `ZATEN_YAKIN`/`KURAL_IHLALI` 409, `SUNUCU_HATASI` 500, `VERITABANI_YOK` 503.

## Asi Servisi Islemleri (HTTP/JSON, `/api/asi/**`)

| REST | SQL | Yetki |
|---|---|---|
| `GET /api/asi/takvim` | - (statik, `services/asi/src/is/takvim2026.js`) | Herkese acik |
| `GET /api/asi/cocuklarim` | `dbo.sp_AsiTakvimiOlustur`, `dbo.vw_AsiTakvimiDetay` | Token sahibi (18 yas alti, kendisi + yakini oldugu) |
| `GET /api/asi/hasta/{hastaId}` | ayni | `dbo.fn_HastaErisimVarMi`; 18+ icin eriskin asi onerileri doner |
| `POST /api/asi/hasta/{hastaId}/asi/{asiKaydiId}/uygulandi` | `dbo.sp_AsiUygulandiIsaretle` | `dbo.fn_AsiYazmaYetkisi` (hasta, onay yetkili yakin/veli, receteyi yazan doktor, ADMIN) |
| `POST /api/asi/hasta/{hastaId}/asi/{asiKaydiId}/geri-al` | `dbo.sp_AsiGeriAl` | ayni |
| `POST /api/asi/yonetim/bildirim-uret` | `dbo.sp_AsiBildirimleriUret` | ADMIN (gateway + servis); servis `ASI_ZAMANLAYICI_DK` araliginda kendisi calistirir |

Takvim: Ulusal Cocukluk Donemi Asilama Takvimi 2026 (1 Eylul 2026 itibariyla) - 20 doz; 9. ay KKK ek dozu, 6'li karma (DaBT-IPA-Hib-HepB), 48. ay DaBT-IPA rapeli, 13 yas Td rapeli.
Hata kodlari: `GECERSIZ_ISTEK` 400, `KIMLIK_YOK` 401, `YETKI_YOK` 403, `HASTA_BULUNAMADI`/`ASI_BULUNAMADI` 404, `KURAL_IHLALI` 409, `SUNUCU_HATASI` 500, `VERITABANI_YOK` 503.

## Ilac Tanima Servisi Islemleri (HTTP/JSON, `/api/ilac-tanima/**`)

| REST | SQL / dis | Not |
|---|---|---|
| `GET /api/ilac-tanima/kamera` | - | Herkese acik HTML: kamera, cihaz ici barkod/karekod okuma (BarcodeDetector), fotograf, sesli okuma (Web Speech, tr-TR) |
| `GET /api/ilac-tanima/barkod/{barkod}` | `dbo.Ilac`, `dbo.IlacTanimaLog` | 8-14 hane; kontrol hanesi tutmazsa `KONTROL_HANESI` bilgi uyarisi |
| `POST /api/ilac-tanima/oku` `{kod}` | ayni | Duz barkod veya GS1 karekod (01 GTIN, 21 SN, 17 SKT, 10 parti); SKT gecmis/yakin uyarisi |
| `POST /api/ilac-tanima/gorsel` `{gorsel}` | Anthropic Messages API | Fotograftan barkod rakamlari / ilac adi (Google Lens benzeri); en cok 5 MB JPEG/PNG/WEBP/GIF |
| `GET /api/ilac-tanima/ara?ad=` | `dbo.Ilac` | Adla arama |
| `GET /api/ilac-tanima/ilac/{ilacId}/ozet` | `dbo.ProspektusBelge` (resmi KT/KUB; yoksa TİTCK’dan o ilacın KT’si) veya `dbo.Prospektus`, `dbo.ProspektusOzet` (onbellek), `dbo.KubKtKaynak` | AI yalniz resmi metni ozetler; `sesliMetin`; AI yoksa / hata verirse kayitli alanlar; `?yenile=true` yalniz ADMIN |
| `PUT /api/ilac-tanima/yonetim/ilac/{ilacId}/belge` | `dbo.sp_ProspektusBelgeKaydet` | ADMIN: TITCK KT/KUB metnini yukler |

Hata kodlari: `GECERSIZ_ISTEK`/`GECERSIZ_BARKOD` 400, `KIMLIK_YOK` 401, `YETKI_YOK` 403, `ILAC_BULUNAMADI`/`PROSPEKTUS_YOK` 404, `DESTEKLENMEYEN_GORSEL` 415, `TANINAMADI` 422, `SUNUCU_HATASI` 500, `AI_HATASI` 502, `AI_KAPALI`/`VERITABANI_YOK` 503.

## IlacRadar Islemleri

| SOAP | REST | Not |
|---|---|---|
| `StokSorgula` | `GET /api/ilacradar/stok` | Istege bagli `ilce`; verilirse yalniz o ilcenin eczanelerine bakilir. Aranan bolgedeki tum eczanelere ulasilmis ve stok yoksa `dbo.IlacTalep` (KARSILANAMADI). Bolgedeki eczanelerden biri bile ulasilamazsa talep kaydedilmez. Stok > 0 adaylar mesafe, nobet ve guven ile siralanir; listedeki ilk uygun eczane `onerilenMi` ile isaretlenir. Katalogda varsa eczane `enlem`/`boylam` doner |
| `Ayirt` | `POST /api/ilacradar/ayirt` | Hasta `X-Kullanici-Id` ile belirlenir; `hastaId` istege bagli; baska hasta icin `dbo.fn_IlacEklemeYetkisi`; kayit `dbo.IlacAyirtma`. Istege bagli `receteKalemId` hastaya, barkoda ve etkin receteye aitse yazilir; uyumsuz kalem 400/409 `RECETE_KALEM_UYUMSUZ` |
| `MuadilOner` | `GET /api/ilacradar/muadil` | `dbo.fn_MuadilIlaclar` |
| `AyirtmaDurum` | `GET /api/ilacradar/ayirt/{kod}?hastaId=` | Hasta `X-Kullanici-Id` ile belirlenir; `hastaId` istege bagli; baska hasta icin `dbo.fn_HastaErisimVarMi` |
| `AyirtmaIptal` | `POST /api/ilacradar/ayirt/{kod}/iptal` | Yalniz BEKLIYOR/ONAYLANDI; hasta `X-Kullanici-Id` ile belirlenir; baska hasta icin `dbo.fn_IlacEklemeYetkisi` |
| `EczaneAyirtmalari` | `GET /api/ilacradar/eczane/ayirtmalar` | ECZACI rolu; eczacinin aktif calistigi eczanedeki BEKLIYOR/ONAYLANDI ayirtmalar; `dbo.fn_EczaciEczaneYetkisi`. ADMIN `eczaneKodu` ile seilen eczaneyi okur |
| `AyirtmaOnayla` | `POST /api/ilacradar/ayirt/{kod}/onayla` | ECZACI rolu; BEKLIYOR -> ONAYLANDI; yetki `dbo.fn_EczaciEczaneYetkisi` ile ayirtmanin eczanesindeki aktif eczacida |
| `AyirtmaReddet` | `POST /api/ilacradar/ayirt/{kod}/reddet` | ECZACI rolu; BEKLIYOR veya ONAYLANDI -> IPTAL; yetki `dbo.fn_EczaciEczaneYetkisi` ile ayirtmanin eczanesindeki aktif eczacida |
| `AyirtmaTeslimEt` | `POST /api/ilacradar/ayirt/{kod}/teslim` | ECZACI rolu; ONAYLANDI -> TESLIM_EDILDI; yetki `dbo.fn_EczaciEczaneYetkisi` ile ayirtmanin eczanesindeki aktif eczacida; recete kalemine bagliysa `dbo.sp_IlacStokHareketKaydet` ile ALIM |
| `EczaneStokOku` | `GET /api/ilacradar/eczane/stok` | ECZACI rolu; eczacinin aktif eczanesindeki fiziksel stok; `dbo.fn_EczaciEczaneYetkisi` |
| `EczaneStokGuncelle` | `POST /api/ilacradar/eczane/stok` | ECZACI rolu; fiziksel adet yazilir; merkezi EczaneStok tablosu yoktur; eczane SOAP `StokGuncelle` veya yerel kaynak |
| — | `GET /api/ilacradar/talep-haritasi` | Yalniz REST; `dbo.vw_KarsilanmayanTalepHaritasi`. Yalniz ADMIN ve ECZACI; eczaci kendi il/ilcesini gorur. Il/ilce eczane ortalamasi `merkezEnlem`/`merkezBoylam` |
| — | `GET /api/ilacradar/ayirtmalar` | Yalniz REST; hastanin son 30 gundeki ayirtmalari, en yeni ustte; `ilacAd` ve `eczaneAd` |
| — | `GET/POST /api/ilacradar/haber-ver`, `POST /api/ilacradar/haber-ver/{id}/iptal` | Yalniz REST; `dbo.StokHaberVer`; stok gorununce `dbo.Bildirim` |

Eczaci islemlerinde `X-Kullanici-Rol` ECZACI degilse 403 `YETKISIZ_ISLEM` doner. Asil yetki karari `dbo.fn_EczaciEczaneYetkisi(@KullaniciId, ayirtmanin EczaneId'si)` fonksiyonundadir. Pasif `EczaneCalisan` baglantisi yetki vermez. Onay/red/teslim islemlerinde ADMIN dahil diger roller yetkisizdir. `GET /eczane/ayirtmalar` icin ADMIN `eczaneKodu` ile okuyabilir. `GET /talep-haritasi` yalniz ADMIN ve ECZACI icindir. Kimlik yoksa 401 `KIMLIK_YOK`, ayirtma yoksa 404 `AYIRTMA_BULUNAMADI`, durum gecisi uygun degilse 409 `AYIRTMA_DURUMU_UYGUN_DEGIL` doner. Gateway `/api/ilacradar/**` yolunu rol bazinda ayirmaz; eczaci yetkisi IlacRadar servisinde denetlenir. SOAP istegi ayni `/api/ilacradar/soap` yolundan geldigi icin gateway yolu tek basina eczaci islemini ayirt edemez.

Hata kodlari: `GECERSIZ_ISTEK`, `GECERSIZ_BARKOD`, `KIMLIK_YOK` (401), `YETKISIZ_ISLEM` (403), `ILAC_BULUNAMADI`, `ECZANE_BULUNAMADI`, `HASTA_BULUNAMADI`, `STOK_YOK`, `AYIRTMA_BULUNAMADI`, `AYIRTMA_DURUMU_UYGUN_DEGIL`, `RECETE_KALEM_UYUMSUZ` (409), `VERITABANI_YOK` (503), `ECZANE_ERISILEMEZ` (503), `SUNUCU_HATASI`.

`ECZANE_ERISILEMEZ`, dagitik stok kaynaginda (`RADAR_STOK_KAYNAGI=uzak`) kullanilir. Kayit defterine ulasilamazsa `StokSorgula`, `MuadilOner` ve `Ayirt` 503 doner. `Ayirt` isleminde hedef eczane servisine ulasilamazsa veya eczane kayit defterinde yoksa da 503 doner ve ayirtma acilmaz. Aramada ulasilamayan tek bir eczane hata uretmez; sonuctan cikarilir.

Dagitik yapinin ic servisleri gateway uzerinden yayinlanmaz:

| Servis | Adres | Kontrat |
|---|---|---|
| Eczane kayit defteri | `http://127.0.0.1:4100` | `services/ilac-radar/openapi/kayit-defteri.yaml` |
| Eczane stok servisleri | `http://127.0.0.1:4101/soap` ... `http://127.0.0.1:4109/soap` | `services/ilac-radar/wsdl/eczane-stok.wsdl` |

## Ortak Kurallar

- JSON alan adlari `camelCase`, proto alan adlari `snake_case` kullanir.
- Gateway kimlik basliklari: `X-Kullanici-Id`, `X-Kullanici-Rol`, `X-Correlation-Id`.
- `X-Correlation-Id` degeri `^[\w.:-]{1,64}$` desenine uymalidir; uymazsa gateway yenisini uretir.
- Dis API cagrilarinda istemci JWT bilgisi iletilmez.
- Gateway HTTP/SOAP route'larinda `zaman-asimi-ms` uygulanir: yanit gecikirse 504, servise baglanilamazsa 503.
- Tum endpoint adlandirmalarinda KPI yolu `GET /api/raporlar/kpi` standardi kullanilir.

## Planned Uclar

`/api/takip/**` route'u aktiftir (TakipServisi). Raporlu ilac takibi, kontrol, doktor paneli, vital olcumler ve bildirim kutusu HAZIR. KPI raporu (`/api/raporlar/kpi`) de ayni serviste HAZIR. Daha once burada planned olan asi ve yakin uclari ayri servislerde HAZIR: `/api/asi/hasta/{id}` (AsiServisi) ve `/api/yakin/hasta/{id}/yakinlar` (YakinServisi). Prospektus servisindeki planned `/api/prospektus/ilac/barkod/{barkod}` ucunun yerini `/api/ilac-tanima/barkod/{barkod}` almistir.
