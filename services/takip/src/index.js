// Takip servisi giriş noktası: HTTP sunucusu + rapor/kontrol bildirim zamanlayıcısı.
//   TAKIP_PORT              HTTP portu (varsayılan 4004)
//   TAKIP_ZAMANLAYICI_DK    rapor/kontrol bildirim turu aralığı, dakika (varsayılan 60; 0 = kapalı)
import * as depo from './veri/depo.js'
import { envYukle, kapat } from './veri/baglanti.js'
import { jsonLog, sunucuOlustur } from './sunucu.js'
import { zamanlayiciOlustur } from './is/zamanlayici.js'

envYukle()

const port = Number(process.env.TAKIP_PORT || 4004)
const aralikDk = Number(process.env.TAKIP_ZAMANLAYICI_DK ?? 60)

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
sunucu.listen(port, () => {
  jsonLog('info', { olay: 'basladi', port, zamanlayiciDk: aralikDk > 0 ? aralikDk : 'kapali' })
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
