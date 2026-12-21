# Yakın Servisi - Yaşlı Yakını Onayı ve Yetki Matrisi

Sahip: (atanmadı). Protokol: HTTP/JSON. Gateway yolu: `/api/yakin/**` (önek kırpılır: `/api/yakin/saglik` -> `/saglik`). Kontrat: [`docs/kontratlar/gateway-openapi.yaml`](../../docs/kontratlar/gateway-openapi.yaml) (Yakin etiketi). SQL: `database/16_yakin_asi_ilac_tanima.sql` bölüm A.

## Ne yapar?

- **Yaşlı / çocuk kendi yakınını ekler:** hasta, yakınını kayıtlı e-postasıyla ekler ve yetkilerini seçer. Hesabı olmayan çocuk veya bakıma muhtaç yaşlı için bunu **yönetici yakın** (veli / vasi) yapar. Eklenen yakına bilgi bildirimi gider.
- **"İlacını içti mi?"**: yakın, hastanın bugünkü dozlarını görür: *İçti*, *Geç içti*, *İçmedi (kaçırıldı)*, *X dk gecikti, henüz içilmedi*, *Saati gelmedi*; dozu kimin işaretlediğini (hastanın kendisi mi, yakını mı) ve son N günün özetini, 30 günlük uyum yüzdesini görür. Kaçırılan ve 30 dk'yı geçen gecikmeler uyarı olarak üstte listelenir.
- **Yakın onayı:** yakının dozu "içti" olarak işaretleme hakkı onay moduna bağlıdır (`dbo.fn_OnayYetkisiVarMi`); her doz için `onaylayabilirMi` döner. İşaretleme yine `POST /api/doz/{dozId}/alindi` ile yapılır (geç doz kaydırma, stok ve bildirim orada).
- **Yakın ilaç ekler:** hasta veya *ilaç ekleme yetkili* yakın, hastaya ilaç ekler (ilaç kimliği veya kameradan okunan barkodla); doz planı hemen üretilir, hasta ve diğer yakınlara bildirim gider. Reçete `EkleyenKullaniciId` ile işaretlenir; ilaç listesinde "Doktor / Hasta / Yakın" kaynağı görünür.

## Yetki matrisi

| Kolon | Anlamı | Kim verir |
|---|---|---|
| `dozOnay` | İlacı "içti" işaretleyebilir: `EVET` / `HAYIR` / `GECIKMEDE` | Onay modu + yakının `onayYetkisi` |
| `gorur` | Dozları ve durumu görür | Her yakın |
| `ilacEkler` | Hastaya ilaç ekler | `ilacEklemeYetkisi` |
| `yakinYonetir` | Yakın ekler/çıkarır, yetki ve onay modunu değiştirir | `yakinYonetimYetkisi` (veli / vasi) |
| `bildirimAlir` | Hatırlatma, gecikme, kaçırılan doz bildirimi | `bildirimAlir` |

Onay modları: `HASTA` (yalnız hasta), `YAKIN` (yalnız onay yetkili yakın), `ORTAK` (ikisi de), `KRITIKTE_YAKIN` (hasta; doz 30 dk'dan fazla gecikirse yakın da).
Kurallar (SQL'de): hesabı olmayan hasta yalnız `YAKIN` modunda olabilir; `YAKIN`/`KRITIKTE_YAKIN` için en az bir onay yetkili yakın gerekir; hesapsız hastanın son yönetici yakını çıkarılamaz; yakın kendini listeden çıkarabilir.

## Uçlar

| Uç | Kim |
|---|---|
| `GET /hastalarim` | Token sahibi: kendisi + yakını olduğu hastalar, bugünkü özet |
| `GET /hasta/{hastaId}/durum?gun=7` | Hasta, yakın, reçeteyi yazan doktor, ADMIN (`dbo.fn_HastaErisimVarMi`) |
| `GET /hasta/{hastaId}/yakinlar` | Aynı (yönetemeyen kişi diğerlerinin e-postasını maskeli görür) |
| `POST /hasta/{hastaId}/yakinlar`, `PATCH`/`DELETE /hasta/{hastaId}/yakinlar/{yakinKullaniciId}`, `PUT /hasta/{hastaId}/onay-modu` | Hasta, yönetici yakın, ADMIN (yakın kendini çıkarabilir) |
| `GET /hasta/{hastaId}/ilaclar` | Görme yetkisi olan |
| `POST /hasta/{hastaId}/ilaclar` | Hasta, ilaç ekleme yetkili yakın, ADMIN |

## Örnek (gateway üzerinden)

```bash
# Mehmet (annesi Ayşe'nin yakını)
TOKEN=$(curl -s -X POST localhost:8080/api/auth/giris -H "Content-Type: application/json" \
  -d '{"eposta":"mehmet@eilac.local","sifre":"Demo123!"}' | jq -r .token)
curl -s localhost:8080/api/yakin/hastalarim -H "Authorization: Bearer $TOKEN"
curl -s "localhost:8080/api/yakin/hasta/1/durum?gun=7" -H "Authorization: Bearer $TOKEN"
curl -s -X POST localhost:8080/api/yakin/hasta/1/ilaclar -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"barkod":"8699514010103","gunlukDozSayisi":2,"saatler":["09:00","21:00"],"bitisTarihi":"2026-12-31","toplamAdet":20}'

# Ayşe yakınını ekler
curl -s -X POST localhost:8080/api/yakin/hasta/1/yakinlar -H "Authorization: Bearer $AYSE" -H "Content-Type: application/json" \
  -d '{"eposta":"elif@eilac.local","iliski":"BAKICI","onayYetkisi":true}'
```

## Çalıştırma ve test

```bash
cd services/yakin
npm ci
npm start   # YAKIN_PORT (varsayılan 4005); veritabanı ayarları takip servisiyle aynı (kök .env, eilac_app)
npm test    # rest.test.js (gerçek HTTP + sahte depo), db.test.js (EIlacDB yoksa atlanır; YAKIN_DB_TEST=0)
```

Hatalar JSON (takip ile aynı gövde): `GECERSIZ_ISTEK` 400, `KIMLIK_YOK` 401, `YETKI_YOK` 403, `HASTA_BULUNAMADI` / `YAKIN_BULUNAMADI` / `KULLANICI_BULUNAMADI` / `ILAC_BULUNAMADI` 404, `ZATEN_YAKIN` / `KURAL_IHLALI` 409, `SUNUCU_HATASI` 500, `VERITABANI_YOK` 503.
