# e-İlaç Frontend (Vue 3 + Tailwind + Capacitor)

Sorumlu: Didem — şablon, tema, ortak bileşenler, Takvim ve Raporlar ekranları.

## Çalıştırma (web)

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```

`/api` istekleri Vite üzerinden gateway'e (`localhost:8080`) gider; gateway'i ayrıca başlatın.

## Mobil (Capacitor, Android)

`android/` klasörü projede hazır. Gereken: Android Studio (SDK ve bir emülatör).

```bash
cd frontend
npm install
npm run mobil:android     # web'i derler, android/ içine kopyalar, Android Studio'yu açar
```

Android Studio'da yeşil ▶ (Run) ile emülatörde açılır. Kodu değiştirince komutu tekrar çalıştırın.

- Emülatör, bilgisayardaki gateway'e otomatik olarak `10.0.2.2:8080` ile ulaşır.
  Gerçek telefonda `frontend/.env.local` içine `VITE_API_ADRES=http://192.168.x.x:8080` yazın.
- İstekler `CapacitorHttp` ile yerel olarak gönderilir; bu yüzden gateway'de ek CORS ayarı gerekmez.
- iOS için: `npx cap add ios` ve `npm run mobil:ios` (Xcode gerekir).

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
