// Dagitik servislerin (eczane stok servisi, kayit defteri) ortak HTTP yardimcilari.
import { randomUUID } from 'node:crypto'

export const KORELASYON_DESENI = /^[\w.:-]{1,64}$/

// Gelen X-Correlation-Id gecerliyse aynen aktarilir, yoksa yenisi uretilir.
export function korelasyonIdAl(basliklar) {
  const gelen = basliklar['x-correlation-id']
  return typeof gelen === 'string' && KORELASYON_DESENI.test(gelen) ? gelen : randomUUID()
}

export function jsonLogOlustur(servis) {
  return (seviye, alanlar) =>
    console.log(JSON.stringify({ zaman: new Date().toISOString(), servis, seviye, ...alanlar }))
}

// Govdeyi okur; sinir asilirsa okumayi birakir ve null doner.
export function govdeOku(req, sinir) {
  return new Promise((coz, reddet) => {
    const parcalar = []
    let boyut = 0
    let asildi = false
    req.on('data', (parca) => {
      boyut += parca.length
      if (boyut > sinir) {
        asildi = true
        return
      }
      if (!asildi) parcalar.push(parca)
    })
    req.on('end', () => coz(asildi ? null : Buffer.concat(parcalar).toString('utf8')))
    req.on('error', reddet)
  })
}
