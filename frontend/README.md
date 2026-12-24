# e-İlaç Frontend (Vue 3 + Tailwind + Capacitor)

Didem’in iskeleti (şablon, tema, Takvim, Raporlar, Profil) üzerine güncel gateway uçları bağlandı: vital ölçüm, raporlu ilaç, bildirim, yakın, ilaç tanıma, İlaçRadar ve KPI.

## Çalıştırma (web)

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```

`/api` istekleri Vite üzerinden gateway’e (`localhost:8080`) gider. 8080 doluysa `frontend/.env.local` içine:

```
GATEWAY_ADRES=http://localhost:8090
```

yazın ve gateway’i aynı portta başlatın (`GATEWAY_PORT=8090`).

Demo hesaplar (şifre `Demo123!`): `ayse@eilac.local`, `mehmet@eilac.local`, `dr.can@eilac.local`, `admin@eilac.local`.

Giriş yokken Takvim ve Raporlar örnek veri gösterir. Takip ve İlaç ekranları oturum ister.

## Mobil (Capacitor)

İlk sefer platformları ekleyin (Android Studio / Xcode gerekir):

```bash
npx cap add android
npx cap add ios
```

Sonrasında:

```bash
npm run mobil:android   # build + senkron + Android Studio’yu açar
npm run mobil:ios       # build + senkron + Xcode’u açar
```

Telefonda gateway’e ulaşmak için `.env.local` içine bilgisayarın ağ adresini yazın:
`VITE_API_ADRES=http://192.168.x.x:8080`

## Yapı

| Klasör | İçerik |
|---|---|
| `src/style.css` | Tema renkleri (`@theme`) — `bg-ana`, `text-soluk` vb. |
| `src/components/` | Ortak bileşenler: UstBar, AltMenu, Kart, Buton, Rozet, SekmeGrubu, BosDurum, Ikon |
| `src/views/` | AnaSayfa, Takvim, Takip, İlaç, Raporlar, Profil |
| `src/api/istemci.js` | Gateway istemcisi (JWT, giriş/çıkış, hasta seçimi) |
| `src/api/randevu.js` | `GET/POST /api/randevular`, `POST /api/randevular/{id}/iptal` |
| `src/api/doz.js` | bugün / geçmiş / alındı / ertele |
| `src/api/asi.js` | çocuk takvimi ve `POST .../uygulandi` |
| `src/api/takip.js` | vital, raporlu ilaç, bildirim, doktor paneli |
| `src/api/kpi.js` | `GET /api/raporlar/kpi`, `POST /api/raporlar/kpi/yenile` |
| `src/api/yakin.js` | hastalarım, durum, yakınlar |
| `src/api/tanima.js` | barkod, arama, prospektüs özeti |
| `src/api/radar.js` | stok, muadil, ayırt |
| `src/api/kaynak.js` | Sunucu yoksa / giriş yapılmadıysa örnek veriye düşer |
| `src/veri/ornek.js` | Örnek veri (alan adları gateway yanıtlarıyla aynı) |

## Ekranlar

- **Takvim:** Randevu, İlaç Dozu (Aldım, Ertele 15 dk), Aşı (Yapıldı).
- **Takip:** Ölçüm girişi ve trend, raporlu ilaç / stok, bildirim kutusu, yakın “içti mi”, doktor paneli.
- **İlaç:** Barkod, ad arama, prospektüs özeti, sesli okuma, eczane stoğu / muadil / ayırt. Kamera: `/api/ilac-tanima/kamera`.
- **Raporlar:** Hasta grafikleri. ADMIN ve DOKTOR için KPI panosu; ADMIN yenileyebilir.
