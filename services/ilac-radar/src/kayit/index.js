// Kayit defteri servisi. KAYIT_PORT (varsayilan 4100), KAYIT_HOST (varsayilan 127.0.0.1), KAYIT_OMUR_SN (varsayilan 15).
import { dinlemeAdresi } from '../ortak/ag.js'
import { kayitDefteriOlustur } from './kayitDefteri.js'
import { kayitSunucuOlustur } from './kayitSunucu.js'

const port = Number(process.env.KAYIT_PORT || 4100)
const host = dinlemeAdresi(process.env.KAYIT_HOST)
const omurMs = Number(process.env.KAYIT_OMUR_SN || 15) * 1000
if (!Number.isInteger(port) || port < 1 || port > 65535 || !(omurMs > 0)) {
  console.error('KAYIT_PORT gecerli bir port, KAYIT_OMUR_SN pozitif olmalidir.')
  process.exit(1)
}
kayitSunucuOlustur({ defter: kayitDefteriOlustur({ omurMs }) }).listen(port, host, () => {
  console.log(`Servis kayit defteri ${host}:${port}`)
})
