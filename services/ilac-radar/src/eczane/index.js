// Eczane stok servisi. Ornek: ECZANE_KODU=ECZ-34-001 ECZANE_PORT=4101 ECZANE_IL=İstanbul ECZANE_ILCE=Kadıköy node src/eczane/index.js
// il/ilce merkezi veritabanindan okunmaz (gevsek bagimlilik); ortam degiskeniyle verilir ve dbo.Eczane'deki yazimla ayni olmalidir.
import { dinlemeAdresi } from '../ortak/ag.js'
import { jsonLogOlustur } from '../ortak/http.js'
import { eczaneSunucuOlustur, VARSAYILAN_STOK_DOSYASI } from './eczaneSunucu.js'
import { yayinlayiciOlustur } from './yayinlayici.js'

function zorunlu(ad) {
  const deger = process.env[ad]
  if (!deger || deger.trim() === '') {
    console.error(`${ad} verilmedi.`)
    process.exit(1)
  }
  return deger.trim()
}

const eczaneKodu = zorunlu('ECZANE_KODU')
const port = Number(zorunlu('ECZANE_PORT'))
const il = zorunlu('ECZANE_IL')
const ilce = zorunlu('ECZANE_ILCE')
const host = dinlemeAdresi(process.env.ECZANE_HOST)
const kayitUrl = process.env.REGISTRY_URL || 'http://127.0.0.1:4100'
const adres = process.env.ECZANE_ADRES || `http://127.0.0.1:${port}/soap`
const aralikMs = Number(process.env.CANLILIK_ARALIGI_SN || 5) * 1000
const log = jsonLogOlustur('eczane-stok')

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('ECZANE_PORT gecerli bir port olmalidir.')
  process.exit(1)
}

let sunucu
try {
  sunucu = eczaneSunucuOlustur({ eczaneKodu, stokDosyasi: process.env.ECZANE_STOK_DOSYASI || VARSAYILAN_STOK_DOSYASI, log })
} catch (e) {
  console.error(e.message)
  process.exit(1)
}

const yayinlayici = yayinlayiciOlustur({ kayitUrl, kayit: { eczaneKodu, il, ilce, adres }, aralikMs, log })
sunucu.listen(port, host, () => {
  console.log(`Eczane stok servisi ${eczaneKodu} ${host}:${port}`)
  yayinlayici.baslat()
})

for (const sinyal of ['SIGINT', 'SIGTERM']) {
  process.on(sinyal, async () => {
    await yayinlayici.durdur()
    sunucu.close(() => process.exit(0))
    setTimeout(() => process.exit(0), 1000).unref()
  })
}
