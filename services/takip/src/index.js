// Takip servisi giriş noktası: HTTP sunucusu + rapor/kontrol bildirim zamanlayıcısı.
//   TAKIP_PORT              HTTP portu (varsayılan 4004)
//   TAKIP_ZAMANLAYICI_DK    rapor/kontrol bildirim turu aralığı, dakika (varsayılan 60; 0 = kapalı)
//   TAKIP_KPI_YENILEME_SAAT KPI veri ambarı (ETL) yenileme aralığı, saat (varsayılan 24; 0 = kapalı)
//   TAKIP_KPI_GUN           her yenilemede yeniden yüklenecek gün sayısı (varsayılan 35)
import * as depo from './veri/depo.js'
import { envYukle, kapat } from './veri/baglanti.js'
import { jsonLog, sunucuOlustur } from './sunucu.js'
import { zamanlayiciOlustur } from './is/zamanlayici.js'

envYukle()

const port = Number(process.env.TAKIP_PORT || 4004)
const aralikDk = Number(process.env.TAKIP_ZAMANLAYICI_DK ?? 60)
const kpiSaat = Number(process.env.TAKIP_KPI_YENILEME_SAAT ?? 24)
const kpiGun = Number(process.env.TAKIP_KPI_GUN || 35)

const { sunucu } = sunucuOlustur({ depo })
const zamanlayici = zamanlayiciOlustur({
  tur: () => depo.bildirimUret(),
  aralikMs: aralikDk > 0 ? aralikDk * 60000 : 0,
  log: jsonLog,
})

// KPI'lar veri ambarından okunur; ETL kurulumda bir kez çalışır, sonrasını bu zamanlayıcı günceller.
const kpiZamanlayici = zamanlayiciOlustur({
  tur: () => depo.kpiYenile({ gun: kpiGun }),
  aralikMs: kpiSaat > 0 ? kpiSaat * 3600000 : 0,
  log: jsonLog,
})

sunucu.on('error', (e) => {
  jsonLog('error', { olay: 'baslatilamadi', hata: e?.message })
  process.exit(1)
})
const host = process.env.TAKIP_HOST?.trim() || '127.0.0.1'
sunucu.listen(port, host, () => {
  jsonLog('info', {
    olay: 'basladi',
    host,
    port,
    zamanlayiciDk: aralikDk > 0 ? aralikDk : 'kapali',
    kpiYenilemeSaat: kpiSaat > 0 ? kpiSaat : 'kapali',
  })
  zamanlayici.baslat()
  kpiZamanlayici.baslat()
})

function kapan(sinyal) {
  jsonLog('info', { olay: 'kapaniyor', sinyal })
  zamanlayici.durdur()
  kpiZamanlayici.durdur()
  sunucu.close(() => kapat().finally(() => process.exit(0)))
  setTimeout(() => process.exit(0), 5000).unref()
}
process.on('SIGINT', () => kapan('SIGINT'))
process.on('SIGTERM', () => kapan('SIGTERM'))
