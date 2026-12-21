# Takip Servisi - Raporlu Ilac ve Doktor Takibi

Sahip: Osman. Protokol: HTTP/JSON. Gateway yolu: `/api/takip/**` (onek kirpilir: `/api/takip/saglik` -> `/saglik`). Kontrat: [`docs/kontratlar/gateway-openapi.yaml`](../../docs/kontratlar/gateway-openapi.yaml) (Takip etiketi).

## Ne yapar?

- **Rapor bitis takibi:** raporlu reçetelerin bitis tarihi, kalan gunu, durumu (`GECERLI`, `YENILEME_YAKLASIYOR` <= 15 gun, `RAPOR_BITTI`).
- **Kalan adet takibi:** her ilacin kalan adedi, kac gun yetecegi, tahmini bitis tarihi ve durumu (`YETERLI`, `RAPOR_BITMEDEN_BITECEK`, `KRITIK`, `BITTI`). Kalan adet, doz alindikca `sp_DozAlimKaydet` -> `sp_IlacStokHareketKaydet` ile zaten duser; eczaneden alim (IlacRadar) ile artar.
- **Kontrol takibi:** kontrol tarihi, kalan gun, durumu (`PLANLANDI`, `YAKLASIYOR` <= 7 gun, `GECTI`, `PLANLANMADI`); hasta veya doktor yeni tarih girebilir.
- **Rapor uzatma:** doktor raporu uzatinca rapora bagli ilaclar da uzar ve **doz plani otomatik tamamlanir** (doz hatirlatici kesintisiz devam eder).
- **Doktor paneli:** doktorun raporlu hastalari, 30 gunluk tedavi uyumu ile. Siralama: oncelik (`YUKSEK`: rapor <= 7 gun, kontrol gecmis veya kritik stoklu ilac var; `ORTA`; `NORMAL`) -> kritik stoklu ilac sayisi -> rapor kalan gun -> kontrol kalan gun.
- **Bildirimler:** saatlik zamanlayici esik gunlerinde bildirim uretir (ayni gun ayni mesaj tekrarlanmaz):
  - rapor bitisine 15, 7, 3, 1, 0 gun -> hasta + yakinlar; 7 ve 0 gun -> doktor
  - kontrole 7, 1, 0 gun ve kontrol 1 gun gectiyse -> hasta + yakinlar
  - ilac rapordan once bitecekse 7, 3, 1 gun kala -> hasta + yakinlar
- **Bildirim kutusu:** kullanicinin tum bildirimleri (doz hatirlatma, gecikme, kacirildi, stok, rapor) ve okundu isaretleme.

Durum hesaplari SQL'dedir (`dbo.fn_RaporluIlacTakip`, `dbo.fn_DoktorRaporluHastalar`, `dbo.sp_ReceteKontrolGuncelle`, `dbo.sp_RaporUzat`, `dbo.sp_RaporKontrolBildirimleriUret` - `database/11_doz_rapor_takip.sql`). Servis bunlari reçete bazinda gruplar ve okunabilir uyari listesi uretir.

## Calistirma

```bash
cd services/takip
npm ci
npm start          # TAKIP_PORT (varsayilan 4004)
```

Veritabani ayarlari IlacRadar ve doz servisi ile aynidir (kok `.env`, `eilac_app`). `TAKIP_ZAMANLAYICI_DK` (varsayilan 60; 0 = kapali) bildirim turu araligidir. Veritabani yoksa `GET /saglik` 503, diger uclar `VERITABANI_YOK` (503) doner.

## Kimlik ve yetki

Servis JWT cozmez; kimligi gateway'in ekledigi `X-Kullanici-Id` ve `X-Kullanici-Rol` basliklarindan alir (gateway istemcinin ayni adli basliklarini siler). Baslik yoksa 401 `KIMLIK_YOK`. Servis portu disari acilmamalidir.

| Uc | Kim |
|---|---|
| `GET /hasta/{hastaId}/raporlu-ilaclar` | Hasta, yakini, hastaya reçete yazmis doktor, ADMIN (`dbo.fn_HastaErisimVarMi`) |
| `PUT /recete/{receteId}/kontrol` | Reçeteyi yazan doktor, ADMIN, hasta veya onay yetkili yakin |
| `POST /recete/{receteId}/rapor-uzat` | Yalniz reçeteyi yazan doktor veya ADMIN |
| `GET /doktor/hastalar` | DOKTOR |
| `GET /bildirimler`, `POST /bildirimler/okundu`, `POST /bildirimler/{id}/okundu` | Token sahibi (yalniz kendi bildirimleri) |
| `POST /yonetim/bildirim-uret` | ADMIN (gateway'de de `/api/takip/yonetim/**` ADMIN) |

## Ornek istekler (gateway uzerinden)

```bash
TOKEN=$(curl -s -X POST localhost:8080/api/auth/giris -H "Content-Type: application/json" \
  -d '{"eposta":"ayse@eilac.local","sifre":"Demo123!"}' | jq -r .token)

curl -s localhost:8080/api/takip/hasta/1/raporlu-ilaclar -H "Authorization: Bearer $TOKEN"
curl -s -X PUT localhost:8080/api/takip/recete/1/kontrol -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -d '{"kontrolTarihi":"2026-12-28"}'
curl -s "localhost:8080/api/takip/bildirimler?yalnizOkunmamis=true" -H "Authorization: Bearer $TOKEN"
```

Doktor (`dr.can@eilac.local` / `Demo123!`):

```bash
curl -s localhost:8080/api/takip/doktor/hastalar -H "Authorization: Bearer $DR_TOKEN"
curl -s -X POST localhost:8080/api/takip/recete/1/rapor-uzat -H "Authorization: Bearer $DR_TOKEN" \
  -H "Content-Type: application/json" -d '{"yeniBitis":"2027-03-31","kontrolTarihi":"2027-01-15"}'
```

`GET /hasta/1/raporlu-ilaclar` cevabi (ozet):

```json
{
  "hastaId": 1, "bugun": "2026-12-01",
  "ozet": { "raporSayisi": 1, "yenilemeGereken": 1, "kontrolYaklasanVeyaGecen": 1, "stokUyarisi": 1 },
  "raporlar": [{
    "receteId": 1, "receteNo": "RX-2026-0001",
    "doktor": { "doktorId": 1, "adSoyad": "Can Öztürk", "brans": "İç Hastalıkları", "kurum": "Kadıköy Devlet Hastanesi" },
    "raporBitis": "2026-12-11", "raporKalanGun": 10, "raporDurumu": "YENILEME_YAKLASIYOR",
    "kontrolTarihi": "2026-12-08", "kontrolKalanGun": 7, "kontrolDurumu": "YAKLASIYOR",
    "ilaclar": [{ "ilacAd": "Delix 5 mg", "kalanAdet": 8, "yeterlilikGun": 8, "tahminiBitisTarihi": "2026-12-09", "stokDurumu": "RAPOR_BITMEDEN_BITECEK" }],
    "uyarilar": [
      { "kod": "RAPOR_YENILEME_YAKLASIYOR", "seviye": "UYARI", "mesaj": "Raporun bitmesine 10 gün kaldı (bitiş 11.12.2026)." },
      { "kod": "RAPOR_BITMEDEN_BITECEK", "seviye": "UYARI", "ilacId": 3, "mesaj": "Delix 5 mg yaklaşık 8 gün yetecek (tahmini bitiş 09.12.2026); rapor daha uzun geçerli." }
    ]
  }]
}
```

Hatalar JSON (IlacRadar ile ayni govde): `{"timestamp","path","status","error","kod","mesaj","requestId"}`. Kodlar: `GECERSIZ_ISTEK` 400, `KIMLIK_YOK` 401, `YETKI_YOK` 403, `HASTA_BULUNAMADI`/`RECETE_BULUNAMADI`/`BILDIRIM_BULUNAMADI` 404, `KURAL_IHLALI` 409, `SUNUCU_HATASI` 500, `VERITABANI_YOK` 503.

## Planned (bu serviste henuz yok)

`/hasta/{id}/vitaller` kontratta PLANNED'dir; servis bu yol icin 404 doner. Asi takvimi ve yakin/onay matrisi ayri servislerde HAZIR: `services/asi` (`/api/asi/**`) ve `services/yakin` (`/api/yakin/**`). Asi hatirlatmalari (`ASI` turu) bu servisin bildirim kutusunda gorunur.

## Test

`npm test` (node:test): `rest.test.js` (gercek HTTP sunucusu + sahte depo), `birim.test.js`, `db.test.js` (gercek EIlacDB; yoksa atlanir, `TAKIP_DB_TEST=0` ile zorla atlanir).
