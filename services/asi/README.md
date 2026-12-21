# Aşı Servisi - Çocuk Aşı Takvimi ve Ebeveyn Takibi

Sahip: (atanmadı). Protokol: HTTP/JSON. Gateway yolu: `/api/asi/**`. Kontrat: [`docs/kontratlar/gateway-openapi.yaml`](../../docs/kontratlar/gateway-openapi.yaml) (Asi etiketi). SQL: `database/16_yakin_asi_ilac_tanima.sql` bölüm B.

## Takvim (2026)

T.C. Sağlık Bakanlığı **Ulusal Çocukluk Dönemi Aşılama Takvimi (2026)**, 1 Eylül 2026 itibarıyla güncel (asi.saglik.gov.tr). Tek kaynak: `src/is/takvim2026.js`; SQL'deki `dbo.AsiTanim` listesi ve `08_ornek_veri.sql` ile birebir aynı olduğu `test/takvim.test.js` ile denetlenir.

| Aşı | Doğum | 2. ay | 4. ay | 6. ay | 9. ay | 12. ay | 18. ay | 24. ay | 48. ay | 13 yaş |
|---|---|---|---|---|---|---|---|---|---|---|
| Hep-B | I | | | | | | | | | |
| BCG | | I | | | | | | | | |
| KPA | | I | II | | | RAPEL | | | | |
| DaBT-İPA-Hib-HepB (6'lı) | | I | II | III | | | RAPEL | | | |
| OPA | | | | I | | | II | | | |
| Suçiçeği | | | | | | I | | | II | |
| KKK | | | | | EK DOZ | I | | | II | |
| Hep-A | | | | | | | I | II | | |
| DaBT-İPA | | | | | | | | | RAPEL | |
| Td | | | | | | | | | | RAPEL |

Planlanan tarih = doğum tarihi + önerilen ay (`dbo.sp_AsiTakvimiOlustur`). 2026'da olmayan eski tanımlar pasiflenir; uygulanmış eski aşılar geçmişte kalır, uygulanmamış eski plan satırları kaldırılır.
Erişkin dönemi (kartın 1. sayfası) bilgi olarak döner: sağlıklı erişkin Td; gebeler Tdab, Td, Grip; 65 yaş ve üzeri Pnömokok, Grip; risk grubu Hepatit B, Hepatit A, Pnömokok, Grip, Meningokok, Suçiçeği, KKK.

## Ne yapar?

- **Ebeveyn takibi:** `GET /cocuklarim` ebeveynin yakını olduğu 18 yaş altı çocukları, "X aşıdan Y'si yapıldı; sıradaki / geciken" özetiyle listeler.
- **Takvim ekranı:** `GET /hasta/{id}` dönemlere göre (Doğum, 2. ay sonu, ...) her aşının durumunu verir: `YAPILDI`, `YAKLASIYOR` (≤ 14 gün), `GECIKTI`, `PLANLANDI`. 18 yaş ve üstü için takvim yerine erişkin önerileri (65+ dahil) döner.
- **İşaretleme:** veli (onay yetkili yakın), hastanın kendisi, reçeteyi yazan doktor veya ADMIN aşıyı "yapıldı" işaretler (tarih ileri olamaz, doğumdan önce olamaz) ya da geri alır.
- **Hatırlatma:** zamanlayıcı (`ASI_ZAMANLAYICI_DK`, varsayılan 360) aşıya 7, 1, 0 gün kala ve 1, 7, 30 gün gecikmede hastaya (hesabı varsa) ve bildirim alan yakınlara (veli) `ASI` bildirimi üretir; aynı gün tekrarlamaz. Bildirimler takip servisinin bildirim kutusunda (`/api/takip/bildirimler`) görünür.

## Uçlar

| Uç | Kim |
|---|---|
| `GET /takvim` | Herkese açık |
| `GET /cocuklarim` | Token sahibi |
| `GET /hasta/{hastaId}` | `dbo.fn_HastaErisimVarMi` |
| `POST /hasta/{hastaId}/asi/{asiKaydiId}/uygulandi` `{uygulananTarih, kurum?}`, `POST .../geri-al` | `dbo.fn_AsiYazmaYetkisi` |
| `POST /yonetim/bildirim-uret` | ADMIN (gateway'de de `/api/asi/yonetim/**`) |

## Çalıştırma ve test

```bash
cd services/asi && npm ci && npm start   # ASI_PORT (4006)
npm test   # rest.test.js, takvim.test.js (JS = SQL = örnek veri), db.test.js (EIlacDB yoksa atlanır; ASI_DB_TEST=0)
```

Hatalar: `GECERSIZ_ISTEK` 400, `KIMLIK_YOK` 401, `YETKI_YOK` 403, `HASTA_BULUNAMADI` / `ASI_BULUNAMADI` 404, `KURAL_IHLALI` 409, `SUNUCU_HATASI` 500, `VERITABANI_YOK` 503.
