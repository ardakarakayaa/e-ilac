// Yakın servisi giriş noktası.
//   YAKIN_PORT   HTTP portu (varsayılan 4005)
import * as depo from './veri/depo.js'
import { envYukle, kapat } from './veri/baglanti.js'
import { jsonLog, sunucuOlustur } from './sunucu.js'

envYukle()

const port = Number(process.env.YAKIN_PORT || 4005)
const { sunucu } = sunucuOlustur({ depo })

sunucu.on('error', (e) => {
  jsonLog('error', { olay: 'baslatilamadi', hata: e?.message })
  process.exit(1)
})
const host = process.env.YAKIN_HOST?.trim() || '127.0.0.1'
sunucu.listen(port, host, () => jsonLog('info', { olay: 'basladi', host, port }))

function kapan(sinyal) {
  jsonLog('info', { olay: 'kapaniyor', sinyal })
  sunucu.close(() => kapat().finally(() => process.exit(0)))
  setTimeout(() => process.exit(0), 5000).unref()
}
process.on('SIGINT', () => kapan('SIGINT'))
process.on('SIGTERM', () => kapan('SIGTERM'))
