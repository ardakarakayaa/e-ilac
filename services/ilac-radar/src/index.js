import * as depo from './veri/depo.js'
import { uzakKaynakOlustur } from './veri/stokKaynagi.js'
import { dinlemeAdresi } from './ortak/ag.js'
import { jsonLog, sunucuOlustur } from './sunucu.js'

const port = Number(process.env.RADAR_PORT || 4003)
const host = dinlemeAdresi(process.env.RADAR_HOST)

// RADAR_STOK_KAYNAGI=uzak: stok, kayit defterinden (REGISTRY_URL, varsayilan http://127.0.0.1:4100) bulunan
// eczane servislerinden SOAP ile sorulur. Verilmezse yerel ornek veri (data/stoklar.json) kullanilir.
const kaynak = process.env.RADAR_STOK_KAYNAGI || 'yerel'
if (kaynak === 'uzak') {
  const zamanAsimiMs = Number(process.env.ECZANE_ZAMAN_ASIMI_MS || 2000)
  depo.stokKaynaginiAyarla(
    uzakKaynakOlustur({ kayitUrl: process.env.REGISTRY_URL || 'http://127.0.0.1:4100', zamanAsimiMs, log: jsonLog }),
  )
} else if (kaynak !== 'yerel') {
  console.error('RADAR_STOK_KAYNAGI yerel veya uzak olmalidir.')
  process.exit(1)
}

sunucuOlustur({ depo }).listen(port, host, () => {
  console.log(`IlacRadar SOAP/REST ${host}:${port} (stok kaynagi: ${kaynak})`)
})
