// Doz servisi giriş noktası: gRPC sunucusu + akıllı hatırlatıcı zamanlayıcısı.
//   DOZ_GRPC_PORT            gRPC portu (varsayılan 50051)
//   DOZ_HOST                 dinleme adresi (varsayılan 127.0.0.1; dışarı açmak için örn. 0.0.0.0)
//   DOZ_ZAMANLAYICI_SN       hatırlatma turu aralığı, saniye (varsayılan 60; 0 = kapalı)
//   DOZ_HATIRLATMA_ONCE_DK, DOZ_TOLERANS_DK, DOZ_UYARI_ARALIGI_DK, DOZ_MAX_UYARI  (bkz. README)
import * as depo from './veri/depo.js'
import { envYukle, kapat } from './veri/baglanti.js'
import { dinle, dinlemeAdresi, jsonLog, sunucuOlustur } from './sunucu.js'
import { uyariAyarlari } from './is/doz.js'
import { zamanlayiciOlustur } from './is/zamanlayici.js'

envYukle()

const port = Number(process.env.DOZ_GRPC_PORT || 50051)
const host = dinlemeAdresi(process.env.DOZ_HOST)
const aralikSn = Number(process.env.DOZ_ZAMANLAYICI_SN ?? 60)
const ayarlar = uyariAyarlari()

const { sunucu, isler } = sunucuOlustur({ depo, ayarlar })
const zamanlayici = zamanlayiciOlustur({ tur: () => isler.uyariTuru(), aralikMs: aralikSn > 0 ? aralikSn * 1000 : 0, log: jsonLog })

try {
  const atanan = await dinle(sunucu, port, host)
  jsonLog('info', { olay: 'basladi', host, port: atanan, zamanlayiciSn: aralikSn > 0 ? aralikSn : 'kapali', ...ayarlar })
  zamanlayici.baslat()
} catch (e) {
  jsonLog('error', { olay: 'baslatilamadi', hata: e?.message })
  process.exit(1)
}

function kapan(sinyal) {
  jsonLog('info', { olay: 'kapaniyor', sinyal })
  zamanlayici.durdur()
  sunucu.tryShutdown(() => {
    kapat().finally(() => process.exit(0))
  })
  setTimeout(() => process.exit(0), 5000).unref()
}
process.on('SIGINT', () => kapan('SIGINT'))
process.on('SIGTERM', () => kapan('SIGTERM'))
