// REST adaptörü: JSON <-> iş katmanı (is/isler.js). Yollar gateway'in /api/ilac-tanima önekini kırptığı hâlidir.
import { jsonGovde } from './cerceve.js'

const tamam = (govde, durum = 200) => ({ durum, govde })

export function rotalar(isler) {
  return [
    {
      // Herkese açık kamera sayfası (gateway: herkese-acik /api/ilac-tanima/kamera). Giriş sayfanın içinde yapılır.
      desen: /^\/kamera$/,
      acik: true,
      GET: async () => {
        const { html, csp } = isler.kamera()
        return {
          durum: 200,
          govde: html,
          baslik: {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Security-Policy': csp,
            'Cache-Control': 'no-cache',
            'X-Content-Type-Options': 'nosniff',
            'Permissions-Policy': 'camera=(self), microphone=()',
          },
        }
      },
    },
    {
      desen: /^\/barkod\/([^/]+)$/,
      GET: async ({ kullanici, p, requestId }) => tamam(await isler.barkod({ kullanici, barkod: p[0], requestId })),
    },
    {
      desen: /^\/oku$/,
      POST: async ({ kullanici, govdeMetni, requestId }) => tamam(await isler.oku({ kullanici, govde: jsonGovde(govdeMetni), requestId })),
    },
    {
      desen: /^\/gorsel$/,
      POST: async ({ kullanici, govdeMetni, requestId }) => tamam(await isler.gorsel({ kullanici, govde: jsonGovde(govdeMetni), requestId })),
    },
    {
      desen: /^\/ara$/,
      GET: async ({ sorgu }) => tamam(await isler.ara({ sorgu })),
    },
    {
      desen: /^\/ilac\/([^/]+)\/ozet$/,
      GET: async ({ kullanici, p, sorgu }) => tamam(await isler.ozet({ kullanici, ilacId: p[0], sorgu })),
    },
    {
      // Gateway'de ayrıca ADMIN rolü ister (/api/ilac-tanima/yonetim/**).
      desen: /^\/yonetim\/ilac\/([^/]+)\/belge$/,
      PUT: async ({ kullanici, p, govdeMetni }) => tamam(await isler.belgeYukle({ kullanici, ilacId: p[0], govde: jsonGovde(govdeMetni) })),
    },
  ]
}
