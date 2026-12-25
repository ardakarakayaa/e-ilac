# Doz Servisi - Akilli Doz Hatirlatici ve Gec Doz Kaydirma

Sahip: Osman. Protokol: gRPC (kontrat: [`proto/doz.proto`](../../proto/doz.proto)). Gateway REST->gRPC koprusu: `gateway/.../doz/DozController.java`.

## Ne yapar?

| Ozellik | Nasil | SQL |
|---|---|---|
| **Doz zamani hatirlatmasi** | Servisin icindeki zamanlayici her dakika, saatine 5 dk kalmis (veya en fazla 30 dk gecmis) bekleyen dozlar icin "Doz zamani (08:00): Glifor 1000 mg, 1 tablet, tok karnina." bildirimi uretir. Ayni doz icin tekrar uretmez; doz ertelenir veya kaydirilirsa yeni saatte yeniden hatirlatir. Hastanin hesabi yoksa (cocuk) veya onay modu YAKIN ise yakinlara da gider. | `dbo.sp_DozHatirlatmalariUret` |
| **Tekrarlayan uyari** | Tolerans (30 dk) gecince her 15 dk'da bir "dozunu almayi unutmayin (n. hatirlatma)"; 2. uyaridan itibaren yakinlar da bilgilendirilir; 3. uyarida doz `KACIRILDI` olur. | `dbo.sp_KacirilanDozlariIsle` |
| **Gec doz kaydirma** | Doz toleranstan gec alinirsa `GEC_ALINDI` olur; sonraki bekleyen dozlar, bir oncekinden en az `MinDozAraligiDk` sonra olacak sekilde zincirleme ileri alinir. Araligi zaten yeterli olan ilk dozda zincir durur (gunluk rutin gereksiz bozulmaz). Her kaydirma `DozKaydirmaLog`'a yazilir. | `dbo.sp_DozAlimKaydet` |
| **Sonra hatirlat (erteleme)** | 5-120 dk; doz saatine en fazla 60 dk kala; bir doz toplamda en fazla 120 dk; bir sonraki dozun saatine ulasamaz. | `dbo.sp_DozErtele` |
| **Bugunku dozlar / gecmis** | Hatirlatici ekrani ve takvim/grafik icin. Erisim: hasta, yakin, receteyi yazan doktor, ADMIN. | `dbo.vw_BugunkuDozlar`, `dbo.fn_HastaDozGecmisi`, `dbo.fn_HastaErisimVarMi` |

Is kurallari veritabanindadir (CONTRIBUTING: "Is kurallari SP/UDF/View uzerinden yonetilir"); servis girdiyi dogrular, erisimi denetler, zamanlayiciyi calistirir ve SQL hata numaralarini gRPC durumuna cevirir.

## Calistirma

```bash
cd services/doz
npm ci
npm start          # DOZ_GRPC_PORT (varsayilan 50051), DOZ_HOST (varsayilan 127.0.0.1)
```

Veritabani: IlacRadar ile ayni sekilde uygulama login'i `eilac_app` ile baglanir; ayarlar kok `.env`'den okunur (`MSSQL_SERVER`, `MSSQL_DATABASE`, `MSSQL_JDBC_USER`, `MSSQL_JDBC_PASSWORD`, `MSSQL_ENCRYPT`, `MSSQL_TRUST_CERT`). Once `npm run db:kur` (kok klasorde) ile `database/11_doz_rapor_takip.sql` dahil kurulum yapilmalidir. SQL Server'da TCP/IP acik olmalidir (bkz. `docs/KURULUM.md`).

Veritabani yoksa servis yine baslar: `Ping` -> `veritabani-yok`, diger RPC'ler `UNAVAILABLE` (gateway'de 503), zamanlayici hatayi loglayip devam eder.

### Ayarlar

| Degisken | Varsayilan | Anlami |
|---|---|---|
| `DOZ_GRPC_PORT` | 50051 | gRPC portu |
| `DOZ_HOST` | 127.0.0.1 | Dinleme adresi. Servis gateway arkasındadır; dışarı açmak için örn. `0.0.0.0` |
| `DOZ_ZAMANLAYICI_SN` | 60 | Hatirlatma + uyari turu araligi (sn). `0` = kapali (yalniz `UyarilariCalistir`) |
| `DOZ_HATIRLATMA_ONCE_DK` | 5 | Doz saatinden kac dk once hatirlatilir (0-60) |
| `DOZ_TOLERANS_DK` | 30 | Bu sureden gec alinan doz `GEC_ALINDI` olur ve sonraki dozlar kaydirilir; ayni sure asilinca tekrarlayan uyari baslar (1-240). Alim ve uyari turu ayni degeri kullanir |
| `DOZ_UYARI_ARALIGI_DK` | 15 | Tekrarlayan uyarilar arasi (1-240) |
| `DOZ_MAX_UYARI` | 3 | Bu kadar uyaridan sonra `KACIRILDI` (1-5) |

Birden fazla servis ornegi calisirsa SQL tarafi (`sp_getapplock` + tekrar kontrolu) cift bildirimi onler.

## Uclar (gateway uzerinden)

| REST | gRPC | Ornek govde / cevap |
|---|---|---|
| `GET /api/doz/saglik` | `Ping` | `{"servis":"DozServisi","durum":"hazir"}` |
| `POST /api/doz/{dozId}/alindi` | `DozAlindi` | govde `{"zamanIso":"2026-12-01T10:40:00"}` (bos = simdi) -> `{"durum":"GEC_ALINDI","kaydirilan":1,"mesaj":"..."}` |
| `POST /api/doz/{dozId}/ertele` | `DozErtele` | govde `{"dakika":15}` -> `{"yeniZaman":"2026-12-01T08:15:00","mesaj":"..."}` |
| `GET /api/doz/hasta/{hastaId}/bugun` | `BugunkuDozlar` | `[{"dozId":7,"ilacAd":"...","planlananZaman":"...","durum":"BEKLIYOR","gecikmeDakika":12,...}]` |
| `GET /api/doz/hasta/{hastaId}/gecmis?gun=30` | `DozGecmisi` | ayni bicimde liste (yeniden eskiye) |
| `POST /api/doz/uyarilar/calistir` (ADMIN) | `UyarilariCalistir` | `{"yeni":3,"hatirlatma":2,"uyari":1,"kacirilan":1}` |

Isaretleyen / isteyen kullanici her zaman JWT'den (`sub`) alinir, istemciden alinmaz. `zamanIso` yerel (`2026-12-01T10:40`) veya ofsetli (`...Z`, `...+03:00`) olabilir; ofsetli zaman Europe/Istanbul saatine cevrilir. Gelecekteki (5 dk'dan fazla) alim zamani reddedilir.

Bildirimler `dbo.Bildirim` tablosuna yazilir; kullanici bunlari `GET /api/takip/bildirimler` ile okur (bkz. `services/takip`).

### Hata eslemesi

| SQL THROW | gRPC | HTTP |
|---|---|---|
| 50020 doz yok | `NOT_FOUND` | 404 |
| 50021 yetki yok | `PERMISSION_DENIED` | 403 |
| 50022 zaten islenmis, 50023 cok erken, 50013 yetersiz stok, 50052-50054 erteleme kurallari | `FAILED_PRECONDITION` | 400 |
| 50050, 50051, 50056 gecersiz girdi | `INVALID_ARGUMENT` | 400 |
| 50055 es zamanli degisiklik | `ABORTED` | 409 |
| baglanti | `UNAVAILABLE` | 503 |
| diger | `INTERNAL` (ayrinti sizdirilmaz, loglanir) | 502 |

## Test

`npm test` (node:test).
- `grpc.test.js`: gercek gRPC sunucusu + `proto/doz.proto`'dan uretilen istemci + bellek ici `test/sahte-depo.js` (SQL kurallarinin kucuk bir modeli). Veritabani gerektirmez; CI'da calisir.
- `birim.test.js`: zaman donusumu, hata esleme, ayarlar, zamanlayici, baglanti yapilandirmasi.
- `db.test.js`: gercek EIlacDB; veritabani yoksa **atlanir** (`DOZ_DB_TEST=0` ile zorla atlanir). Yalniz okur ve kayit degistirmeyen ret senaryolarini dener.

SQL tarafinin senaryo testi: `database/12_dogrulama_doz_takip.sql` (`npm run db:dogrula`).

## Klasor yapisi

| Yol | Gorev |
|---|---|
| `src/index.js` | Giris: gRPC sunucusu + zamanlayici, duzgun kapanis |
| `src/sunucu.js` | gRPC servis tanimi, korelasyon kimligi, loglama, hata esleme |
| `src/is/doz.js` | Girdi dogrulama, erisim kontrolu, proto donusumu, ayarlar |
| `src/is/zamanlayici.js` | Ust uste binmeyen periyodik tur |
| `src/is/zaman.js` | ISO zaman -> yerel saat (Europe/Istanbul) |
| `src/is/hatalar.js` | Hata kodlari ve SQL/gRPC eslemesi (tek kaynak) |
| `src/veri/depo.js` | **Tek** veri erisim modulu (parametreli SQL) |
| `src/veri/baglanti.js` | MSSQL baglanti havuzu |
