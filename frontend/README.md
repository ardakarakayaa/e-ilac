# e-İlaç Frontend (Vue 3 + Tailwind + Capacitor)

Didem’in iskeleti (şablon, tema, Takvim, Raporlar, Profil) üzerine güncel gateway uçları bağlandı: vital ölçüm, raporlu ilaç, bildirim, yakın, ilaç tanıma, İlaçRadar ve KPI.

## Çalıştırma (web)

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```

`/api` istekleri Vite üzerinden gateway’e gider. Varsayılan hedef `http://localhost:8080`dır. Bu makinede gateway `8090` ise `frontend/.env.local` zorunludur:

```
GATEWAY_ADRES=http://localhost:8090
```

`.env.local` yoksa veya `GATEWAY_ADRES` boşsa istekler 8080’e gider. Arayüzde API adresini elle yazacak bir alan yoktur. Gateway’i aynı portta başlatın (`GATEWAY_PORT=8090` veya `calistir.bat`).

Demo hesaplar (şifre `Demo123!`): `ayse@eilac.local`, `mehmet@eilac.local`, `elif@eilac.local`, `dr.can@eilac.local`, `admin@eilac.local`, `eczaci@eilac.local`.

Profil üzerinden üye kaydı, şifremi unuttum ve şifre sıfırlama yapılabilir. Üst çubuktan açık / koyu tema seçilir. Raporlar sayfasından doz ve uyum PDF raporları indirilir.

Ana sayfa ve Profil girişsiz açılır. Takvimde Randevu ve İlaç Dozu giriş ister; Aşı sekmesinde ulusal takvim herkese açıktır, kişisel takip kilitlenir. Takip, Raporlar ve İlaç giriş yokken bulanık içerik üzerinde kilit gösterir.

## Mobil (Capacitor)

İlk sefer platformları ekleyin (Android Studio gerekir; iOS klasörü Windows’ta üretilmez):

```bash
npx cap add android
npx cap add ios
```

`capacitor.config.json` Android şemasını `http` yapar; WebView kökeni `http://localhost` olur. Gateway CORS listesine bu köken, `https://localhost` ve `capacitor://localhost` eklenmelidir (`CORS_IZINLI_ORIGINLER`, bkz. `docs/KURULUM.md`).

Sonrasında:

```bash
npm run mobil:android   # build + senkron + Android Studio’yu açar
npm run mobil:ios       # build + senkron + Xcode’u açar
```

Native kabukta Vite proxy yoktur. Adres derleme anında gömülür; uygulama içinde sonradan elle girilmez. Derlemeden önce `frontend/.env.local` içine gateway adresini yazın:

```
# Android emülatörü (host makine)
VITE_API_ADRES=http://10.0.2.2:8090

# Fiziksel telefon, aynı Wi-Fi
VITE_API_ADRES=http://192.168.x.x:8090
```

`VITE_API_ADRES` derleme anında gömülür; değişince `npm run mobil:senkron` gerekir. Gateway `0.0.0.0` dinler. Windows güvenlik duvarı 8090’ı (veya `GATEWAY_PORT`) LAN’dan açmalıdır. HTTP API için Android `usesCleartextTraffic`; kamera, konum ve bildirim izinleri `AndroidManifest.xml` içindedir. iOS için `Info.plist` anahtarları: `NSCameraUsageDescription`, `NSPhotoLibraryUsageDescription`, `NSLocationWhenInUseUsageDescription`.

Teslim paketleri (`teslim/`): `e-ilac-emulator-debug.apk` (`http://10.0.2.2:8090`) ve `e-ilac-telefon-debug.apk` (`http://192.168.x.x:8090`). Debug imza yeter. APK istemcidir; gateway, Doz gRPC, Node servisleri ve MSSQL ayrıca ayakta olmalıdır. Gemini anahtarı telefona veya APK içine konmaz; fotoğraf ve özet sunucudaki tanıma servisine gider. Telefon paketindeki LAN adresi derleme anındaki makineye göredir. Kurulum: `adb install -r teslim/e-ilac-emulator-debug.apk`. Android kabuğu `frontend/android/` altındadır.

## Yapı

| Klasör | İçerik |
|---|---|
| `src/style.css` | Tema renkleri (`@theme`): kırmızı `ana`, beyaz `yuzey`, açık gri `zemin` — `bg-ana`, `text-soluk` vb. |
| `src/components/` | Ortak bileşenler: UstBar, AltMenu, Kart, Buton, Rozet, SekmeGrubu, BosDurum, Ikon, KilitEkran, AnalizKart, EczaneHaritasi, TalepHaritasi |
| `src/views/` | AnaSayfa, Takvim, Takip, İlaç, Raporlar, Profil |
| `src/api/istemci.js` | Gateway istemcisi (JWT, giriş/çıkış, hasta seçimi) |
| `src/api/randevu.js` | `GET/POST /api/randevular`, `POST /api/randevular/{id}/iptal` |
| `src/api/doz.js` | bugün / geçmiş / alındı / ertele |
| `src/api/asi.js` | çocuk takvimi, ulusal `GET /api/asi/takvim` ve `POST .../uygulandi` |
| `src/api/takip.js` | vital, raporlu ilaç, bildirim, doktor paneli |
| `src/api/kpi.js` | `GET /api/raporlar/kpi`, `POST /api/raporlar/kpi/yenile`, `GET /api/raporlar/olap` |
| `src/api/yakin.js` | hastalarım, durum, yakınlar |
| `src/api/tanima.js` | barkod, arama, prospektüs özeti |
| `src/api/prospektus.js` | `POST /api/prospektus/sohbet` |
| `src/api/radar.js` | stok, muadil, ayırt, ayırtmalar, eczacı, talep listesi |
| `src/api/kaynak.js` | Giriş varken sunucu yanıtını kullanır; giriş yokken örnek veriye düşer (kilitli ekranlar bu yolu kullanmaz) |
| `src/veri/ornek.js` | Örnek veri (alan adları gateway yanıtlarıyla aynı) |

## Ekranlar

- **Takvim:** Randevu ve İlaç Dozu giriş ister. Aşı sekmesinde ulusal çocuk takvimi açık kalır; kişisel takip kilitlenir. Çocuk aşıları turkuaz, erişkin aşıları mavi görünür. Kaçırılan doz ve geciken aşı kırmızı vurgulanır.
- **Takip:** Giriş yokken bulanık içerik üzerinde kilit. Ölçüm girişi, zaman eksenli trend ve ölçüm tablosu, raporlu ilaç / stok, bildirim kutusu, yakın hasta listesi ve “içti mi”, doktor paneli. Yakın sekmesinde kişi satırındaki düğme seçilmemişse Seç, seçilince Seçili olur. Ölçüm ve rapor sekmelerinde durum özeti, kısa analiz ve durum raporu.
- **İlaç:** Giriş yokken kilit. Barkod, ad arama, tam ekran kamera tarayıcısı, prospektüs özeti, Türkçe sohbet yanıtı, sesli okuma (duraklat / devam / durdur), eczane stoğu / muadil / ayırt. Konum izni istenir; il cihaz konumundan dolar. Doktor kendi hasta kaydını ve reçete yazdığı hastayı seçip ayırtabilir. Stok sonucu Liste / Harita sekmeleriyle gösterilir (Leaflet + OpenStreetMap; harita karoları için internet gerekir). Stok listesinde önerilen eczane işaretlenir; hastanın o ilaca ait reçete kalemi varsa ayırt isteğine eklenir. Ayırtmalarım son 30 günü ilaç adı, eczane adı, durum ve kalan süre ile gösterir; iptal onay ister. Karşılanmayan talep listesinin üstünde ilçe daire haritası vardır. Eczacı kuyrukta onay / teslim / red yapar ve kendi eczanesinin fiziksel stoğunu günceller. Hasta güncel adedi ve “gelince haber ver” kaydını görür. ADMIN Yönetim sekmesinden TİTCK KT/KÜB metnini `dbo.ProspektusBelge` kaydına yazar. Yedek kamera sayfası: `/api/ilac-tanima/kamera`.
- **Raporlar:** Giriş yokken kilit. Hasta grafikleri, durum özeti, kısa analiz ve durum raporu. Çocuk ve erişkin aşıları ayrı renklerde. Kaçırılan doz ve geciken aşı vurgulanır. ADMIN ve DOKTOR için KPI panosu ve SSAS küp kartı; ADMIN KPI yenileyebilir.
