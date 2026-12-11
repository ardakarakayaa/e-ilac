# Servis Kontratlari

Bu dokuman contract-first calisma modelinde servisler arasi teknik sozlesmeleri ozetler.

## Servis Matrisi

| Servis | Protokol | Kontrat | Gateway Yolu | Durum |
|---|---|---|---|---|
| Gateway API | REST/JSON + JWT | `docs/kontratlar/gateway-openapi.yaml` | `/api/**` | Aktif |
| Doz Servisi | gRPC | `proto/doz.proto` | `/api/doz/**` | Aktif |
| Prospektus Servisi | HTTP/JSON | `docs/kontratlar/gateway-openapi.yaml` | `/api/prospektus/**` | Aktif |
| Takip Modulleri | HTTP/JSON | `docs/kontratlar/gateway-openapi.yaml` | `/api/takip/**` | Planned |
| IlacRadar | SOAP 1.1/WSDL + REST/JSON | `services/ilac-radar/wsdl/ilacradar.wsdl`, `docs/kontratlar/gateway-openapi.yaml` | `/api/ilacradar/**` | Aktif |
| OpenFDA | HTTPS/JSON | `https://open.fda.gov/apis/` | `/api/dis/openfda/**` | Aktif |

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

`/api/takip/**` kapsamindaki uc noktalar (raporlu ilac takibi, asi takvimi, vital trendleri, yakin/onay matrisi) planlanan asamadadir. Bu yollar kontratta tutulur ancak Gateway route konfigrasyonu ve servis implementasyonu tamamlandiktan sonra aktiflestirilir.
