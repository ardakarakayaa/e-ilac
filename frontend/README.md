# e-İlaç Frontend (Vue 3 + Tailwind + Capacitor)

Sorumlu: Didem — şablon, tema, ortak bileşenler, Takvim ve Raporlar ekranları.

## Çalıştırma (web)

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```

`/api` istekleri Vite üzerinden gateway'e (`localhost:8080`) gider; gateway'i ayrıca başlatın.

## Mobil (Capacitor)

İlk sefer platformları ekleyin (Android Studio / Xcode gerekir):

```bash
npx cap add android
npx cap add ios
```

Sonrasında:

```bash
npm run mobil:android   # build + senkron + Android Studio'yu açar
npm run mobil:ios       # build + senkron + Xcode'u açar
```

Telefonda gateway'e ulaşmak için `.env.local` içine bilgisayarın ağ adresini yazın:
`VITE_API_ADRES=http://192.168.x.x:8080`

## Yapı

| Klasör | İçerik |
|---|---|
| `src/style.css` | Tema renkleri (`@theme`) — `bg-ana`, `text-soluk` vb. |
| `src/components/` | Ortak bileşenler: UstBar, AltMenu, Kart, Buton, Rozet, SekmeGrubu, BosDurum, Ikon |
| `src/views/` | Sayfalar: AnaSayfa, Takvim (randevu/doz/aşı), Raporlar, Profil |
| `src/api/istemci.js` | Gateway istemcisi (JWT, giriş/çıkış, hasta seçimi) |
| `src/api/randevu.js` | `GET/POST /api/randevular`, `POST /api/randevular/{id}/iptal` |
| `src/api/doz.js` | `GET /api/doz/hasta/{id}/bugun`, `/gecmis`, `POST /api/doz/{id}/alindi` (gRPC köprüsü) |
| `src/api/asi.js` | `GET /api/asi/cocuklarim`, `GET /api/asi/hasta/{id}` |
| `src/api/kaynak.js` | Sunucu yoksa / giriş yapılmadıysa örnek veriye düşer, nedenini gösterir |
| `src/veri/ornek.js` | Örnek veri (alan adları gateway yanıtlarıyla aynı) |

## Ekranlar

- **Takvim:** Randevu (kontrol tarihleri + MHRS randevuları, kaydet/iptal), İlaç Dozu (bugün, "Aldım"), Aşı (çocuk aşı takvimi) — aylık takvim görünümü.
- **Raporlar:** İlaç uyumu, kaçırılan doz, aşı tamamlanma, yaklaşan randevu göstergeleri; günlük doz durumu, ilaç bazında uyum ve aşı durumu grafikleri. `/api/raporlar/kpi` hazır olunca göstergeler oradan okunacak; şimdilik mevcut uçlardan hesaplanıyor.
