// İlaç tanıma servisi giriş noktası.
//   ILAC_TANIMA_PORT   HTTP portu (varsayılan 4007)
//   GEMINI_API_KEY     doluysa Gemini ile fotoğraftan tanıma ve AI prospektüs özeti açılır
//   ANTHROPIC_API_KEY  Gemini yoksa Claude yedek olarak kullanılır (bkz. src/is/ai.js)
import * as depo from './veri/depo.js'
import { envYukle, kapat } from './veri/baglanti.js'
import { jsonLog, sunucuOlustur } from './sunucu.js'
import { aiOlustur } from './is/ai.js'
import { openFdaKaynak } from './is/openfda.js'

envYukle()

const port = Number(process.env.ILAC_TANIMA_PORT || 4007)
const ai = aiOlustur()
const { sunucu } = sunucuOlustur({ depo, ai, fda: openFdaKaynak })

sunucu.on('error', (e) => {
  jsonLog('error', { olay: 'baslatilamadi', hata: e?.message })
  process.exit(1)
})
const host = process.env.ILAC_TANIMA_HOST?.trim() || '127.0.0.1'
sunucu.listen(port, host, () => jsonLog('info', { olay: 'basladi', host, port, ai: ai ? ai.model : 'kapali' }))

function kapan(sinyal) {
  jsonLog('info', { olay: 'kapaniyor', sinyal })
  sunucu.close(() => kapat().finally(() => process.exit(0)))
  setTimeout(() => process.exit(0), 5000).unref()
}
process.on('SIGINT', () => kapan('SIGINT'))
process.on('SIGTERM', () => kapan('SIGTERM'))
