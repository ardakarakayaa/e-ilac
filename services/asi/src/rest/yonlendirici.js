// REST adaptörü: JSON <-> iş katmanı (is/isler.js). Yollar gateway'in /api/asi önekini kırptığı hâlidir.
import { jsonGovde } from './cerceve.js'

const tamam = (govde, durum = 200) => ({ durum, govde })

export function rotalar(isler) {
  return [
    {
      // Herkese açık (gateway: herkese-acik /api/asi/takvim).
      desen: /^\/takvim$/,
      acik: true,
      GET: async () => tamam(isler.takvim(), 200),
    },
    {
      desen: /^\/cocuklarim$/,
      GET: async ({ kullanici }) => tamam(await isler.cocuklarim({ kullanici })),
    },
    {
      desen: /^\/hasta\/([^/]+)$/,
      GET: async ({ kullanici, p }) => tamam(await isler.hasta({ kullanici, hastaId: p[0] })),
    },
    {
      desen: /^\/hasta\/([^/]+)\/asi\/([^/]+)\/uygulandi$/,
      POST: async ({ kullanici, p, govdeMetni }) =>
        tamam(await isler.uygulandi({ kullanici, hastaId: p[0], asiKaydiId: p[1], govde: jsonGovde(govdeMetni) })),
    },
    {
      desen: /^\/hasta\/([^/]+)\/asi\/([^/]+)\/geri-al$/,
      POST: async ({ kullanici, p }) => tamam(await isler.geriAl({ kullanici, hastaId: p[0], asiKaydiId: p[1] })),
    },
    {
      // Gateway'de ayrıca ADMIN rolü ister (/api/asi/yonetim/**).
      desen: /^\/yonetim\/bildirim-uret$/,
      POST: async ({ kullanici }) => tamam(await isler.bildirimUret({ kullanici })),
    },
  ]
}
