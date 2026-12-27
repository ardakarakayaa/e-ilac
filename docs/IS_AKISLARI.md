# e-İlaç iş akışları

Bu dosya sohbet penceresi değişince veya makine yeniden başlayınca kaldığımız yerden devam etmek içindir.
Kaynak gerçek: bu dosya. Bir iş bitince kutuyu işaretle, `Durum` satırını güncelle, `Sonraki iş`i kaydır.

Son güncelleme: 2026-12-25
Dal: `feat/frontend-vital-kpi`
Taban commit: `eaa55e1` (üstüne henüz commit edilmemiş canvas düzeltmeleri var)

## Nasıl devam edilir

1. Bu dosyayı aç.
2. `Durum` ve `Sonraki iş` satırlarına bak.
3. Yalnız o iş akışındaki işaretlenmemiş ilk maddeyi yap.
4. Bitince doğrulama maddesini çalıştır, kutuyu işaretle, bu dosyayı kaydet.
5. Commit isteme: kullanıcı açıkça istemeden commit atılmaz.

Yeni sohbette örnek komut:

```
docs/IS_AKISLARI.md dosyasına göre kaldığımız yerden devam et. Sonraki işi yap, bitince bu dosyayı güncelle.
```

## Durum

- Tamamlanan önceki tur: canvas hataları ve onaylı plan (oturum, ilaç/kamera, ayırt yaşam döngüsü, haber ver, teslimde eczane stoğu, doktor/yakın/aşı, prospektüs MSSQL, health, bind, JWT issuer).
- Aktif akış: A–E, F kapsama alınanlar ve G (harita / ayırtma kartı) tamamlandı. F6 ve F2 koşullu duruyor
- Sonraki iş: F6 veya F2 yalnız koşul gerçekleşince. `frontend/android/` repo kararı ayrı duruyor; klasör yerelde duruyor. PR #24 birleştirilmedi; G maddeleri yerelde yazıldı
- F kapsamı: F8 APK, F5 Postman koleksiyonu, F7 eczacı stok güncelleme (üçü de bitti)
- F koşullu: F6 IEEE SDD/SRS (hoca yazılı rapor isterse), F2 gRPC olay akışı (sunumda unary gRPC zayıf kalırsa; konu ayırt yaşam döngüsü)
- F kapsam dışı: F1 Firebase push, F3 mama/medikal katalog, F4 C# geçişi, F5 Python test göçü

## Sıra

Bağımlılık sırası:

1. **A — Arayüz ve belge dürüstlüğü** (küçük, görünür boşluklar)
2. **B — İlaçRadar iş bütünlüğü** (teslimin hasta stoğuna bağlanması, broker seçimi)
3. **C — Klinik ekranlar** (doz kaydırma, vital grafik, ulusal aşı takvimi)
4. **D — Çalıştırma, güvenlik, CI**
5. **E — Native mobil paket**
6. **F — Sunum / teslim** (F8 APK, F5 Postman, F7 eczacı stok; F6 ve F2 koşullu)

A, B’yi beklemez. B, sözleşme değiştirdiği için A’dan sonra gelir. E, D’deki CORS ve çalıştırma netleşmeden mağaza paketine dönülmez.

---

## A — Arayüz ve belge dürüstlüğü

Amaç: mevcut uçları ekrana bağlamak, yanlış/eski metinleri düzeltmek.

- [x] **A1** Yakın rolünde takip edilen hastaları göster. `yakinHastalarim` sonucu Takip Yakın sekmesinde listelensin; seçince `hastaSec` çalışsın.
  - Dosyalar: `frontend/src/views/Takip.vue`, `frontend/src/api/yakin.js`
  - Bitti: `mehmet@` girişinde Ayşe seçilmeden de hasta listesi görünür.
- [x] **A2** Eczacı kuyruğunda `hastaId` yerine hasta adı göster. Gerekirse eczane ayırtma yanıtına `hastaAdSoyad` ekle; önce OpenAPI.
  - Dosyalar: `docs/kontratlar/gateway-openapi.yaml`, `services/ilac-radar/src/veri/depo.js`, `frontend/src/views/Ilac.vue`
  - Bitti: kuyruk satırında hasta adı var.
- [x] **A3** Prospektüs sohbetini İlaç ekranına bağla. `POST /api/prospektus/sohbet` (`ilacId` veya `barkod` + `soru`).
  - Dosyalar: `frontend/src/api/tanima.js` veya yeni `prospektus.js`, `frontend/src/views/Ilac.vue`
  - Bitti: Parol kartından soru sorulunca MSSQL özeti görünür.
- [x] **A4** Prospektüs sesli okumasında Duraklat, Devam ve Durdur. Sayfa değişince veya özet kapanınca konuşma kesilsin. Yedek `kamera.html` aynı kontrolleri göstersin.
  - Dosyalar: `frontend/src/views/Ilac.vue`, `services/ilac-tanima/public/kamera.html`, `frontend/README.md`
  - Bitti: Parol özetinde Sesli oku sonrası Durdur konuşmayı keser; Duraklat/Devam görünür; sayfadan çıkınca ses durur.
- [x] **A5** Talep haritası metnini düzelt: bu bir listedir. İlçe boşken talep yazılmadığını ekranda söyle. İstenirse il geneli için kuralı ayrıca konuş.
  - Dosyalar: `frontend/src/views/Ilac.vue`
  - Bitti: kullanıcı ilçe gerektiğini görür.
- [x] **A6** Eski kamera sayfasını ve kurulum notunu güncelle. Vue içi tarayıcı asıl yol; `kamera.html` yedek kalsın.
  - Dosyalar: `docs/KURULUM.md`, `frontend/README.md`, `services/ilac-tanima/public/kamera.html`
- [x] **A7** Eski Planned metinlerini düzelt.
  - Dosyalar: `services/ilac-radar/README.md` (haber ver ve teslim stoğu artık Aktif; Planned olarak broker seçimi ve ReceteKalemId kalsın)
- [x] **A8** A doğrulaması: yakın hasta seçimi, eczacı kuyruk adı, sohbet, sesli okuma durdur, İlaç ekranı dar/masaüstü.

---

## B — İlaçRadar iş bütünlüğü

Amaç: teslimin hasta defterine yazılması ve eczane seçiminin belgedeki kurala yaklaşması.
Kural: önce OpenAPI / WSDL / SOAP, sonra kod.

- [x] **B1** Kontrat: `POST /api/ilacradar/ayirt` isteğine isteğe bağlı `receteKalemId`. SOAP `Ayirt` için aynı alan. Uyumsuz kalem 400/409.
  - Dosyalar: `docs/kontratlar/gateway-openapi.yaml`, `services/ilac-radar/wsdl/`, `docs/ILACRADAR.md`, `docs/kontratlar/SERVIS_KONTRATLARI.md`
- [x] **B2** Backend: ayırt açılırken kalem hastaya ve barkoda aitse `dbo.IlacAyirtma.ReceteKalemId` yazılsın. Kalem yoksa mevcut davranış sürsün.
  - Dosyalar: `services/ilac-radar/src/is/radar.js`, `src/veri/depo.js`, testler
- [x] **B3** Arayüz: hastanın o ilaca ait aktif reçete kalemi varsa ayırt isteğine eklensin. Birden fazla kalemde seçim.
  - Dosyalar: `frontend/src/api/radar.js`, `frontend/src/views/Ilac.vue`, gerekirse `frontend/src/api/yakin.js` (`hastaIlaclari`)
  - Bitti: bağlı teslimde `stokHareketiYazildi: true` ve `ReceteKalem.KalanAdet` artar; eczane stoğu düşmeye devam eder.
- [x] **B4** Broker eczane seçimi. Bugün tüm eczaneler sorulup sıralanıyor. Kural: stok > 0 adaylar içinden mesafe, nöbet, güven ile tek öneri; kullanıcı yine listeden seçebilir.
  - Dosyalar: önce `docs/ILACRADAR.md` §8, sonra `src/is/radar.js`, İlaç ekranı
  - Bitti: konum varken önerilen eczane işaretlenir.
- [x] **B5** B doğrulaması: Parol veya Delix ayırt → onay → teslim; hasta kalan adedi ve eczane stoğu birlikte kontrol edilir. İlaçRadar testleri yeşil.

---

## C — Klinik ekranlar

Amaç: sunumdaki doz ve vital vaadini mevcut servislerle tamamlamak. Yeni protokol yok.

- [x] **C1** Doz ekranında kaydırılan sonraki saatleri göster. `DozAlindi` cevabındaki `kaydirilan` / mesaj ve güncel `BugunkuDozlar` kullanılsın.
  - Dosyalar: `frontend/src/views/Takvim.vue`, `frontend/src/api/doz.js`
  - Bitti: Delix `11:44 · asıl 09:00 · +164 dk kaydı`; geç Aldım sonrası akşam Glifor `21:23 · asıl 20:00`.
- [x] **C2** Vital grafiğe zaman ekseni ve ölçüm listesi. Mevcut `/vitaller` yanıtı yeter.
  - Dosyalar: `frontend/src/views/Takip.vue`
  - Bitti: Nabız grafiğinde 26 Kas 08:00 – 24 Ara 23:45 ekseni ve ölçüm listesi.
- [x] **C3** Ulusal aşı takvimini (`GET /api/asi/takvim`) Takvim Aşı sekmesinde bilgi olarak göster. Çocuk seçici durur.
  - Dosyalar: `frontend/src/api/asi.js`, `frontend/src/views/Takvim.vue`
  - Bitti: Elif girişinde Deniz seçici duruyor; Doğum–13 yaş dönemleri görünüyor.
- [x] **C4** C doğrulaması: geç Aldım sonrası saatlerin kayması, vital grafik, aşı takvim metni.

---

## D — Çalıştırma, güvenlik, CI

Amaç: yığını ayağa kaldırmayı ve kalite ağını sıkılaştırmak.

- [x] **D1** Doz gRPC varsayılanını `127.0.0.1` yap. `DOZ_HOST` ile değişsin.
  - Dosyalar: `services/doz/src/index.js`, `src/sunucu.js`
  - Bitti: `netstat` `127.0.0.1:50051` gösterdi; `0.0.0.0` yok.
- [x] **D2** Gateway isteklerini `dbo.ServisCagriLog` tablosuna yaz. Mevcut `X-Correlation-Id` kullanılsın. Tablo şeması değişmesin.
  - Dosyalar: `gateway/src/main/java/...`, `database/01_tablolar.sql` yalnız okunur
  - Bitti: `d5-health-1` satırı `gateway / GET /api/health / REST / 200`.
- [x] **D3** Kökten tek komut: MSSQL ayaktayken gateway + Node servisleri + Vite. Windows uyumlu olsun.
  - Dosyalar: kök `package.json`, yeni `scripts/yigin.mjs` veya eşdeğeri, `docs/KURULUM.md`
  - Bitti: `npm run yigin` sonrası `/api/health` UP; Vite `:5173` aynı sağlığı proxy etti.
- [x] **D4** Prospektüs servisine test ekle; CI’ya `services/prospektus` job’u koy. Frontend için en azından `npm run build` CI’da çalışsın.
  - Dosyalar: `services/prospektus/`, `.github/workflows/ci.yml`
  - Bitti: prospektüs 7 test, gateway 38 test, frontend build geçti. CI işleri: gateway, ilac-radar, doz, takip, yakin, asi, ilac-tanima, prospektus, frontend.
- [x] **D5** D doğrulaması: `netstat` ile dozun localhost dinlediği, tek komutla `/api/health` UP, CI job listesi.

---

## E — Native mobil paket

Amaç: aynı Vue kodunu Android/iOS kabuğunda çalıştırmak. Web davranışı bozulmaz.

- [x] **E1** Gateway CORS listesine Capacitor kökenlerini ekle (`capacitor://localhost`, `http://localhost`, gerekirse LAN). `CORS_IZINLI_ORIGINLER` belgelensin.
  - Dosyalar: `gateway/src/main/resources/application.yml`, `.env.example`, `docs/KURULUM.md`
  - Bitti: OPTIONS `capacitor://localhost`, `http://localhost`, `https://localhost` ve `http://localhost:5173` için `Access-Control-Allow-Origin` döndü. Gateway 39 test.
- [x] **E2** Bu makinede `npx cap add android` (ve macOS varsa `ios`). Üretilen klasörler repoya alınacaksa kullanıcıya sor.
  - Bitti: `frontend/android/` üretildi. iOS Windows’ta yok. Klasör git’e eklenmedi; repo kararı sonraya bırakıldı.
- [x] **E3** Telefonda `VITE_API_ADRES` ile gateway’e bağlan. Kamera izni Info.plist / AndroidManifest.
  - Dosyalar: `frontend/capacitor.config.json`, `frontend/android/app/src/main/AndroidManifest.xml`, `frontend/README.md`
  - Bitti: emülatör derlemesi `VITE_API_ADRES=http://10.0.2.2:8090`. Manifest’te CAMERA ve cleartext var. Ana sayfada `Sunucu: UP`.
- [x] **E4** E doğrulaması: web 5173 durur; Android emülatör veya cihazdan giriş + barkod.
  - Bitti: Vite `:5173` 200 ve proxy `/api/health` UP. Emülatörde `ayse@` girişi; barkod `8699514010103` → Parol 500 mg. Web’de aynı giriş ve Parol kartı duruyor.

Not: iOS klasörü Windows’ta üretilemez. E2 Android ile sınırlı kalabilir.

---

## F — Sunum / teslim

A–E ders isterini kapatır: 6 katman, SOAP (İlaçRadar), gRPC (gateway → Doz, unary, `127.0.0.1:50051`), Node.js/Vue.js API, hazır API (OpenFDA). Vue ve Android kabuğu gateway’e REST gider; gRPC telefonda konuşulmaz. F2 bu yüzden gRPC maddesi için zorunlu değildir.

Mobil kabuk Android’de çalışır. Teslim için kurulabilir APK gerekir. Yereldeki `frontend/android/app/build/outputs/apk/debug/app-debug.apk` debug derlemedir; içine emülatör adresi `http://10.0.2.2:8090` gömülüdür. APK istemcidir: gateway, Doz gRPC, Node servisleri ve MSSQL ayrıca ayakta olmalıdır. APK git’e konmaz. `frontend/android/` klasörünün repoya alınması ayrı karardır; APK üretmek için şart değildir.

Sıra: F8, F5, F7. F6 ve F2 yalnız koşul gerçekleşince açılır.

### Kapsama alınanlar

- [x] **F8** Android debug APK teslimi. Emülatör paketi `VITE_API_ADRES=http://10.0.2.2:8090` ile üretilir. Fiziksel telefon aynı Wi-Fi’deyse ikinci paket `http://192.168.x.x:8090` ile üretilir. Debug imza yeter; mağaza release istenmedikçe imzalı release yok. Paketler `teslim/` altında repoda durur.
  - Dosyalar: `frontend/.env.local` (derleme anı), `frontend/android/`, `frontend/README.md`
  - Bitti: `teslim/e-ilac-emulator-debug.apk` (`10.0.2.2:8090`) emülatöre kuruldu; Ayşe girişi ve ana sayfada `Sunucu: UP`. Telefon paketi `teslim/e-ilac-telefon-debug.apk` (`192.168.1.202:8090`); USB telefon yoktu, LAN health UP. Web `5173` 200. APK `teslim/` altında ve git’te izlenir.
- [x] **F5** Postman koleksiyonu. Sunumda giriş, SOAP `StokSorgula`, REST `/api/doz` (gRPC köprüsü), OpenFDA gösterilir. Python test göçü yok; mevcut Node/Maven/CI testleri kalır.
  - Dosyalar: yeni `docs/postman/` veya eşdeğeri, `docs/KURULUM.md` kısa not
  - Bitti: `npx newman@6.2.1 run docs/postman/e-ilac-sunum.postman_collection.json` gateway `8090` üzerinde 5 istek, 10 assertion, 0 hata.
- [x] **F7** Eczacı stok güncelleme ekranı. Stok eczanenin malıdır; merkezi `EczaneStok` tablosu açılmaz. Önce `eczane-stok.wsdl` üzerine yazma işlemi, sonra eczacı ekranı. Hasta tarafında güncel adet ve “gelince haber ver” görünür.
  - Dosyalar: `services/ilac-radar/wsdl/eczane-stok.wsdl`, eczane SOAP servisi, İlaç ekranı, ilgili OpenAPI
  - Bitti: eczacı Şehzadeler Glifor adedini 0’dan 3’e yazdı; Ayşe stok sorgusunda Şehzadeler `3 adet` ve Ayırt gördü. Hasta POST 403. İlaçRadar 162 test. Demo stok 0’a döndü.

### Koşullu

- [ ] **F6** IEEE SDD ve SRS. Hoca yazılı IEEE rapor isterse yazılır. İstemezse mevcut mimari ve kontrat belgeleri yeter.
- [ ] **F2** gRPC olay akışı. Unary Doz çağrıları gRPC iletişimini karşılar. Sunumda ek gösterim gerekirse konu stok kopyası değil ayırt yaşam döngüsüdür (açıldı, onaylandı, teslim, süre doldu). Gateway tarayıcıya SSE/WebSocket köprüsü kurar.

### Kapsam dışı

- **F1** Firebase / cihaz push. Bildirim uygulama içi `dbo.Bildirim` kutusundadır.
- **F3** Mama / medikal ürün kataloğu. Ürün ilaç ve sağlık takibidir.
- **F4** C# geçişi. İş API’si Node.js/Vue.js kalır; gateway Java’dır.
- **F5** Python test göçü. Python yalnız TİTCK aktarımında kalır.

---

## G — Harita, ayırtma kartı, eczacı hata metni

PR #24 alınmadı. Aynı fikirler mevcut kontrata ve İlaç ekranına yerelde eklendi. Yeni `/ayirtmalarim` veya `/eczaci` ucu yok.

- [x] **G1** Stok ve muadil yanıtında eczane `enlem`/`boylam`. Önce WSDL/OpenAPI.
  - Dosyalar: `services/ilac-radar/wsdl/ilacradar.wsdl`, `docs/kontratlar/gateway-openapi.yaml`, `src/is/radar.js`
  - Bitti: Manisa Parol stokunda Yunusemre ve diğer eczaneler katalog konumunu döndü.
- [x] **G2** Stok sonucu Liste / Harita. Leaflet + OpenStreetMap. İşaretçide ad, adet, Ayırt.
  - Dosyalar: `frontend/src/components/EczaneHaritasi.vue`, `frontend/src/views/Ilac.vue`
  - Bitti: Harita Manisa işaretçilerini çizdi; Yunusemre popup’ından AYR-28A148C7 açıldı. Eczacı popup’ında Ayırt yok.
- [x] **G3** Karşılanmayan talep listesinin üstünde ilçe daire haritası. Liste ve “ilçe gerekir” uyarısı durur.
  - Dosyalar: `src/veri/depo.js` (`merkezEnlem`/`merkezBoylam`), `frontend/src/components/TalepHaritasi.vue`
  - Bitti: Manisa / Şehzadeler için daire, liste ve daire notu göründü.
- [x] **G4** Ayırtmalarım son 30 gün. Mevcut `GET /ayirtmalar`; `ilacAd`/`eczaneAd`. Kartta durum ve kalan süre; iptal onay ister. Ekranda en yeni 15 kayıt.
  - Dosyalar: `src/is/radar.js`, `src/veri/depo.js`, `Ilac.vue`, `Rozet.vue`
  - Bitti: AYR-87B1D5A5 kartında Bekliyor ve `60 dk kaldı`; onay sonrası AYR-28A148C7 İptal oldu.
- [x] **G5** Eczacı 403/409 için Türkçe metin.
  - Bitti: başka eczane onayı `Bu işlem için yetkin yok: …`; iptal edilmiş ayırtma onayı `Ayırtmanın durumu bu işleme uygun değil…`.
- [x] **G6** G doğrulaması: İlaçRadar 164 test, frontend build, İlaç ekranı hasta ve eczacı.

---

## Doğrulama hesapları

Şifre tüm demo hesaplarda `Demo123!`.

| Rol | E-posta |
|---|---|
| Hasta | `ayse@eilac.local` |
| Yakın | `mehmet@eilac.local` |
| Çocuk velisi | `elif@eilac.local` |
| Doktor | `dr.can@eilac.local` |
| Eczacı | `eczaci@eilac.local` |
| Admin | `admin@eilac.local` |

Yerel yığın (Tomcat 8080’i tutuyorsa): gateway `8090`, Vite `5173`, `frontend/.env.local` içinde `GATEWAY_ADRES=http://localhost:8090`.

## Günlük

| Tarih | Ne oldu |
|---|---|
| 2026-12-25 | Canvas düzeltmeleri uygulandı. Bu iş akışı dosyası yazıldı. Sonraki iş A1. |
| 2026-12-25 | A4: İlaç ekranı ve yedek kamera sayfasında sesli okumaya Duraklat / Devam / Durdur eklendi. Sonraki iş A1. |
| 2026-12-25 | A bölümü tamamlandı: yakın hasta listesi, eczacı kuyruk adı, prospektüs sohbeti, talep listesi metni, kamera yedek notu, Planned metinleri. Sonraki iş B1. |
| 2026-12-25 | B bölümü tamamlandı: receteKalemId bağlama, önerilen eczane, Delix AYR-95BFA299 teslim (kalan 15→16, Şehzadeler 3→2), İlaçRadar 158 test. Sonraki iş C1. |
| 2026-12-25 | C bölümü tamamlandı: kaydırılan doz saatleri, vital zaman ekseni ve ölçüm listesi, ulusal aşı takvimi. Glifor 08:00 geç alındı, akşam dozu 20:00 → 21:23. Sonraki iş D1. |
| 2026-12-25 | D bölümü tamamlandı: doz 127.0.0.1, ServisCagriLog, `npm run yigin`, prospektüs/frontend CI. netstat 127.0.0.1:50051; health UP; çağrı logu d5-health-1. Sonraki iş E1. |
| 2026-12-25 | E bölümü tamamlandı: Capacitor CORS, Android klasörü, emülatörde Ayşe girişi ve Parol barkodu. iOS Windows’ta üretilmedi. `frontend/android/` repo kararı sonraya bırakıldı. Sonraki iş F (isteğe bağlı). |
| 2026-12-25 | F kapsamı kararlaştırıldı: gRPC unary Doz ile duruyor; mobil Android için F8 APK teslimi. Kapsam F8, F5 Postman, F7 eczacı stok. F6 ve F2 koşullu. F1, F3, F4 ve Python test göçü kapsam dışı. Sonraki iş F8. |
| 2026-12-25 | F kapsama alınanlar tamamlandı: eczacı stok (WSDL `StokGuncelle`, ekran, hasta 3 adet), Postman/newman 5 istek yeşil, emülatör APK Ayşe + `Sunucu: UP`, telefon APK LAN adresi gömülü. `teslim/` gitignore. F6 ve F2 koşullu. `frontend/android/` repo kararı ayrı. |
| 2026-12-25 | G tamamlandı: PR #24 alınmadan stok haritası, talep daire haritası, 30 günlük ayırtma kartı ve eczacı 403/409 metinleri yerelde yazıldı. İlaçRadar 164 test, frontend build. Sonraki iş F6 veya F2 yalnız koşul gerçekleşince. |
