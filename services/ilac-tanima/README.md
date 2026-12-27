# İlaç Tanıma Servisi - Kamera / Barkod / Karekod + AI Prospektüs Özeti

Sahip: (atanmadı). Protokol: HTTP/JSON. Gateway yolu: `/api/ilac-tanima/**` (zaman aşımı 90 sn; ilk KT alımı buna dahildir). Kontrat: [`docs/kontratlar/gateway-openapi.yaml`](../../docs/kontratlar/gateway-openapi.yaml) (IlacTanima etiketi). SQL: `database/16_yakin_asi_ilac_tanima.sql` bölüm C.

## Akış

1. Asıl yol Vue İlaç ekranındaki kamera tarayıcısıdır. Yedek olarak **`http://<gateway>/api/ilac-tanima/kamera`** açılır (giriş sayfanın içinde yapılır; kamera için HTTPS veya localhost gerekir).
2. Kamera kutudaki **barkodu veya karekodu cihazın kendisi okur** (tarayıcının `BarcodeDetector` API'si; Android Chrome'da var). Okunan metin `POST /oku`'ya gider:
   - düz barkod (EAN-13 / GTIN-14) veya **İTS karekodu** (GS1 DataMatrix: `01` GTIN, `21` seri no, `17` son kullanma, `10` parti) çözülür (`src/is/gs1.js`);
   - ilaç `dbo.Ilac` kataloğunda bulunur; son kullanma tarihi geçmişse **kritik uyarı**, 30 günden azsa uyarı verilir.
3. Cihaz okuyamazsa (iPhone Safari gibi) **"Fotoğraf çek ve tanı"**: fotoğraf `POST /gorsel`'e gider, AI kutudaki barkod rakamlarını / karekod yazısını / ilaç adını okur (Google Lens benzeri), katalogla eşleştirir (barkodla; olmazsa ad + doz ile; birden çok aday çıkarsa kullanıcı seçer).
4. Bulunan ilaç için `GET /ilac/{id}/ozet`: **resmi prospektüsün sade özeti** ekranda gösterilir ve tarayıcının Türkçe sesiyle **okunur** (Web Speech API, `sesliMetin`).

## AI prospektüs özeti - güvenlik kuralları

- Kaynak önceliği: `dbo.ProspektusBelge` (resmi Kullanma Talimatı / KÜB metni) > `dbo.Prospektus` (kayıtlı özet alanları). Belge yoksa servis TİTCK KÜB/KT listesinden o ilacı eşler ve yalnız o KT PDF’sini alır. İkisi de yoksa OpenFDA denenir; o da yoksa `PROSPEKTUS_YOK` (özet uydurulmaz).
- `scripts/sgk_ilac.xlsx` aktarımı `dbo.Ilac` kataloğunu doldurur. `npm run db:kubkt-indeks` PDF indirmeden KÜB/KT adres listesini yazar. İlk özet isteği eşleşen KT metnini `dbo.ProspektusBelge` içine kaydeder. ADMIN yüklemesi yedek yoldur.
- İlk kez üretilen özet `dbo.ProspektusOzet` içine ve, resmi satır yoksa, `dbo.Prospektus` listesine `IlacId` ile yazılır. Aynı ilaç yeniden sorulunca bu kayıt kullanılır; OpenFDA ve model tekrar çağrılmaz. Resmi TİTCK satırının üzerine yazılmaz.
- Model yalnız bu metni özetler; metinde olmayan bilgi, doz önerisi veya yorum eklemesi yasaktır. Çıktı JSON olarak ayrıştırılır, alanlar tür/uzunluk denetiminden geçer; **sesli metin modelden değil**, doğrulanmış alanlardan sabit kalıpla üretilir ve her zaman "tıbbi tavsiye değildir; dozu doktorunuz belirler" uyarısıyla biter.
- Özet, kaynak metnin SHA-256'sı + model ile önbelleğe alınır (`dbo.ProspektusOzet`); belge değişince yeniden üretilir. `?yenile=true` yalnız ADMIN.
- AI kapalıysa (`GEMINI_API_KEY` ve `ANTHROPIC_API_KEY` boş) veya hata/zaman aşımı olursa: barkod/karekod tanıma çalışmaya devam eder, fotoğraftan tanıma `AI_KAPALI` (503) döner, özet kayıtlı prospektüs alanlarından verilir (`uretim.yontem = KURAL`).
- Fotoğraflar saklanmaz; yalnız tanıma denetim kaydı (`dbo.IlacTanimaLog`: kim, yöntem, okunan değer, bulunan ilaç) tutulur. Fotoğraf en çok 5 MB, JPEG/PNG/WEBP/GIF, içerik imzası türle uyuşmalıdır.

## Uçlar

| Uç | Not |
|---|---|
| `GET /kamera` | Herkese açık HTML (CSP: yalnız aynı kaynağa bağlanır) |
| `GET /barkod/{barkod}` | Elle girilen 8-14 haneli barkod |
| `POST /oku` `{kod}` | Kameranın okuduğu ham metin (barkod / karekod) |
| `POST /gorsel` `{gorsel: "data:image/jpeg;base64,..."}` | AI ile fotoğraftan tanıma |
| `GET /ara?ad=parol` | Adla arama |
| `GET /ilac/{ilacId}/ozet` | Özet + `sesliMetin` + kaynak + üretim yöntemi |
| `PUT /yonetim/ilac/{ilacId}/belge` `{belgeTuru: KT\|KUB, metin, kaynakUrl?, belgeTarihi?}` | ADMIN: resmi metni yükler |

## Ortam değişkenleri

| Değişken | Varsayılan | Not |
|---|---|---|
| `ILAC_TANIMA_PORT` | 4007 | |
| `GEMINI_API_KEY` | (boş) | Ücretsiz AI Studio anahtarı. Doluysa Gemini kullanılır. Repoya yazmayın, yalnız `.env` |
| `ANTHROPIC_API_KEY` | (boş) | Gemini yoksa Claude yedek. Repoya yazmayın, yalnız `.env` |
| `ILAC_TANIMA_AI_MODEL` | `gemini-3.5-flash-lite` | Gemini için hızlı Flash modeli. Claude kullanılıyorsa görsel destekli bir Claude modeli |
| `ILAC_TANIMA_AI_ZAMAN_ASIMI_MS` | 25000 | Gateway zaman aşımı (90000) bundan büyük olmalı |

## Çalıştırma ve test

```bash
cd services/ilac-tanima && npm ci && npm start
npm test   # gs1.test.js, ai.test.js (sahte fetch), rest.test.js (sahte depo + sahte AI), db.test.js (EIlacDB yoksa atlanır)
```

Hatalar: `GECERSIZ_ISTEK` / `GECERSIZ_BARKOD` 400, `KIMLIK_YOK` 401, `YETKI_YOK` 403, `ILAC_BULUNAMADI` / `PROSPEKTUS_YOK` 404, `DESTEKLENMEYEN_GORSEL` 415, `TANINAMADI` 422, `SUNUCU_HATASI` 500, `AI_HATASI` 502, `AI_KAPALI` / `VERITABANI_YOK` 503.
