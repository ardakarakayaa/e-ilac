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
| Takip Servisi (raporlu ilac, kontrol, doktor paneli, bildirim kutusu) | HTTP/JSON | `docs/kontratlar/gateway-openapi.yaml` | `/api/takip/**` | Aktif |
| Takip: asi, vital, yakin uclari | HTTP/JSON | `docs/kontratlar/gateway-openapi.yaml` | `/api/takip/hasta/{id}/asilar\|vitaller\|yakinlar` | Planned |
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

Hata kodlari: `GECERSIZ_ISTEK` 400, `KIMLIK_YOK` 401, `YETKI_YOK` 403, `HASTA_BULUNAMADI`/`RECETE_BULUNAMADI`/`BILDIRIM_BULUNAMADI` 404, `KURAL_IHLALI` 409, `SUNUCU_HATASI` 500, `VERITABANI_YOK` 503. Govde IlacRadar ile ayni bicimdedir.

## IlacRadar Islemleri

| SOAP | REST | Not |
|---|---|---|
| `StokSorgula` | `GET /api/ilacradar/stok` | Istege bagli `ilce`; stok yoksa `dbo.IlacTalep` (KARSILANAMADI) |
| `Ayirt` | `POST /api/ilacradar/ayirt` | `hastaId` zorunlu; kayit `dbo.IlacAyirtma` |
| `MuadilOner` | `GET /api/ilacradar/muadil` | `dbo.fn_MuadilIlaclar` |
| `AyirtmaDurum` | `GET /api/ilacradar/ayirt/{kod}?hastaId=` | Sahiplik `hastaId` ile |
| `AyirtmaIptal` | `POST /api/ilacradar/ayirt/{kod}/iptal` | Yalniz BEKLIYOR/ONAYLANDI |
| — | `GET /api/ilacradar/talep-haritasi` | Yalniz REST; `dbo.vw_KarsilanmayanTalepHaritasi` |

Hata kodlari: `GECERSIZ_ISTEK`, `GECERSIZ_BARKOD`, `ILAC_BULUNAMADI`, `ECZANE_BULUNAMADI`, `HASTA_BULUNAMADI`, `STOK_YOK`, `AYIRTMA_BULUNAMADI`, `AYIRTMA_DURUMU_UYGUN_DEGIL`, `VERITABANI_YOK`, `SUNUCU_HATASI`.

## Ortak Kurallar

- JSON alan adlari `camelCase`, proto alan adlari `snake_case` kullanir.
- Gateway kimlik basliklari: `X-Kullanici-Id`, `X-Kullanici-Rol`, `X-Correlation-Id`.
- `X-Correlation-Id` degeri `^[\w.:-]{1,64}$` desenine uymalidir; uymazsa gateway yenisini uretir.
- Dis API cagrilarinda istemci JWT bilgisi iletilmez.
- Gateway HTTP/SOAP route'larinda `zaman-asimi-ms` uygulanir: yanit gecikirse 504, servise baglanilamazsa 503.
- Tum endpoint adlandirmalarinda KPI yolu `GET /api/raporlar/kpi` standardi kullanilir.

## Planned Uclar

`/api/takip/**` route'u aktiftir (TakipServisi). Raporlu ilac takibi, kontrol, doktor paneli ve bildirim kutusu HAZIR; asi takvimi, vital trendleri ve yakin/onay matrisi uclari (`/api/takip/hasta/{id}/asilar|vitaller|yakinlar`) planlanan asamadadir ve servis bu yollar icin simdilik 404 doner. Bu uclar ayni servise (veya ayri bir servise ve gateway'de daha ozel bir `yol`a) eklenebilir.
