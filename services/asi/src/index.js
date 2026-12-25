// Aşı servisi giriş noktası: HTTP sunucusu + aşı hatırlatma zamanlayıcısı.
//   ASI_PORT              HTTP portu (varsayılan 4006)
//   ASI_ZAMANLAYICI_DK    aşı hatırlatma turu aralığı, dakika (varsayılan 360; 0 = kapalı)
import * as depo from './veri/depo.js'
import { envYukle, kapat } from './veri/baglanti.js'
import { jsonLog, sunucuOlustur } from './sunucu.js'
import { zamanlayiciOlustur } from './is/zamanlayici.js'

envYukle()

const port = Number(process.env.ASI_PORT || 4006)
const aralikDk = Number(process.env.ASI_ZAMANLAYICI_DK ?? 360)

const { sunucu } = sunucuOlustur({ depo })
const zamanlayici = zamanlayiciOlustur({
  tur: () => depo.bildirimUret(),
  aralikMs: aralikDk > 0 ? aralikDk * 60000 : 0,
  log: jsonLog,
})

sunucu.on('error', (e) => {
  jsonLog('error', { olay: 'baslatilamadi', hata: e?.message })
  process.exit(1)
})
const host = process.env.ASI_HOST?.trim() || '127.0.0.1'
sunucu.listen(port, host, () => {
  jsonLog('info', { olay: 'basladi', host, port, zamanlayiciDk: aralikDk > 0 ? aralikDk : 'kapali' })
  zamanlayici.baslat()
})

function kapan(sinyal) {
  jsonLog('info', { olay: 'kapaniyor', sinyal })
  zamanlayici.durdur()
  sunucu.close(() => kapat().finally(() => process.exit(0)))
  setTimeout(() => process.exit(0), 5000).unref()
}
process.on('SIGINT', () => kapan('SIGINT'))
process.on('SIGTERM', () => kapan('SIGTERM'))
