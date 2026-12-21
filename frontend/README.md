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
| `src/api/istemci.js` | Gateway istemcisi (JWT başlığı ekler) |
| `src/veri/ornek.js` | Backend hazır olana kadar örnek veri |
