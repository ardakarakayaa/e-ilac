// Girdi denetimi yardımcıları (tek kaynak). Hatalı girdi -> GECERSIZ_ISTEK (400).
import { ServisHatasi } from './hatalar.js'

const INT_UST = 2147483647
const TARIH = /^(\d{4})-(\d{2})-(\d{2})$/

export function kimlik(deger, ad) {
  const n = typeof deger === 'string' && /^\d+$/.test(deger) ? Number(deger) : deger
  if (!Number.isSafeInteger(n) || n <= 0 || n > INT_UST) {
    throw new ServisHatasi('GECERSIZ_ISTEK', `${ad} pozitif tam sayı olmalıdır.`)
  }
  return n
}

export function tarih(deger, ad, { zorunlu = true } = {}) {
  if (deger === undefined || deger === null || deger === '') {
    if (zorunlu) throw new ServisHatasi('GECERSIZ_ISTEK', `${ad} zorunludur (YYYY-AA-GG).`)
    return null
  }
  const m = typeof deger === 'string' ? deger.match(TARIH) : null
  const t = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null
  if (!t || t.getUTCFullYear() !== +m[1] || t.getUTCMonth() !== +m[2] - 1 || t.getUTCDate() !== +m[3]) {
    throw new ServisHatasi('GECERSIZ_ISTEK', `${ad} YYYY-AA-GG biçiminde geçerli bir tarih olmalıdır.`)
  }
  return deger
}

export function mantiksal(deger, ad, { varsayilan } = {}) {
  if (deger === undefined || deger === null) {
    if (varsayilan === undefined) return null
    return varsayilan
  }
  if (typeof deger !== 'boolean') throw new ServisHatasi('GECERSIZ_ISTEK', `${ad} true veya false olmalıdır.`)
  return deger
}

export function metin(deger, ad, { zorunlu = true, enCok = 200, enAz = 1 } = {}) {
  if (deger === undefined || deger === null || (typeof deger === 'string' && deger.trim() === '')) {
    if (zorunlu) throw new ServisHatasi('GECERSIZ_ISTEK', `${ad} zorunludur.`)
    return null
  }
  if (typeof deger !== 'string') throw new ServisHatasi('GECERSIZ_ISTEK', `${ad} metin olmalıdır.`)
  const t = deger.trim()
  if (t.length < enAz || t.length > enCok) throw new ServisHatasi('GECERSIZ_ISTEK', `${ad} ${enAz}-${enCok} karakter olmalıdır.`)
  return t
}

export function secenek(deger, ad, liste, { zorunlu = true } = {}) {
  if (deger === undefined || deger === null || deger === '') {
    if (zorunlu) throw new ServisHatasi('GECERSIZ_ISTEK', `${ad} zorunludur (${liste.join(', ')}).`)
    return null
  }
  const d = typeof deger === 'string' ? deger.toUpperCase() : deger
  if (!liste.includes(d)) throw new ServisHatasi('GECERSIZ_ISTEK', `${ad} şunlardan biri olmalıdır: ${liste.join(', ')}.`)
  return d
}

export function sayi(deger, ad, { alt, ust, tam = false, zorunlu = true } = {}) {
  if (deger === undefined || deger === null || deger === '') {
    if (zorunlu) throw new ServisHatasi('GECERSIZ_ISTEK', `${ad} zorunludur.`)
    return null
  }
  const n = typeof deger === 'string' && deger.trim() !== '' ? Number(deger) : deger
  if (typeof n !== 'number' || !Number.isFinite(n) || (tam && !Number.isInteger(n)) || (alt !== undefined && n < alt) || (ust !== undefined && n > ust)) {
    throw new ServisHatasi('GECERSIZ_ISTEK', `${ad} ${alt ?? '-∞'}-${ust ?? '∞'} arasında ${tam ? 'tam ' : ''}sayı olmalıdır.`)
  }
  return n
}

// "2026-12-30" -> "30.12.2026"
export const trTarih = (t) => (t ? `${t.slice(8, 10)}.${t.slice(5, 7)}.${t.slice(0, 4)}` : '')
