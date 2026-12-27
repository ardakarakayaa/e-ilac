// REST adaptörü: JSON <-> iş katmanı (is/isler.js). Yollar gateway'in /api/yakin önekini kırptığı hâlidir.
import { jsonGovde } from './cerceve.js'

const tamam = (govde, durum = 200) => ({ durum, govde })

export function rotalar(isler) {
  return [
    {
      desen: /^\/hastalarim$/,
      GET: async ({ kullanici }) => tamam(await isler.hastalarim({ kullanici })),
    },
    {
      desen: /^\/hasta\/([^/]+)\/durum$/,
      GET: async ({ kullanici, p, sorgu }) => tamam(await isler.durum({ kullanici, hastaId: p[0], sorgu })),
    },
    {
      desen: /^\/hasta\/([^/]+)\/yakinlar$/,
      GET: async ({ kullanici, p }) => tamam(await isler.yakinlar({ kullanici, hastaId: p[0] })),
      POST: async ({ kullanici, p, govdeMetni }) =>
        tamam(await isler.yakinEkle({ kullanici, hastaId: p[0], govde: jsonGovde(govdeMetni) }), 201),
    },
    {
      desen: /^\/hasta\/([^/]+)\/yakinlar\/([^/]+)$/,
      PATCH: async ({ kullanici, p, govdeMetni }) =>
        tamam(await isler.yakinGuncelle({ kullanici, hastaId: p[0], yakinKullaniciId: p[1], govde: jsonGovde(govdeMetni) })),
      DELETE: async ({ kullanici, p }) => tamam(await isler.yakinKaldir({ kullanici, hastaId: p[0], yakinKullaniciId: p[1] })),
    },
    {
      desen: /^\/hasta\/([^/]+)\/onay-modu$/,
      PUT: async ({ kullanici, p, govdeMetni }) => tamam(await isler.onayModu({ kullanici, hastaId: p[0], govde: jsonGovde(govdeMetni) })),
    },
    {
      desen: /^\/hasta\/([^/]+)\/ilaclar$/,
      GET: async ({ kullanici, p }) => tamam(await isler.ilaclar({ kullanici, hastaId: p[0] })),
      POST: async ({ kullanici, p, govdeMetni }) =>
        tamam(await isler.ilacEkle({ kullanici, hastaId: p[0], govde: jsonGovde(govdeMetni) }), 201),
    },
    {
      desen: /^\/hasta\/([^/]+)\/ilaclar\/([^/]+)$/,
      DELETE: async ({ kullanici, p }) => tamam(await isler.ilacKaldir({ kullanici, hastaId: p[0], receteKalemId: p[1] })),
    },
  ]
}
