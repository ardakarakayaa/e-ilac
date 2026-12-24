// Zaman yardımcıları. Veritabanı DATETIME2'yi sunucu yerel saatinde (Europe/Istanbul) tutar;
// servis ile veritabanı arasında zaman her zaman ofsetsiz "YYYY-MM-DDTHH:mm:ss" metni olarak taşınır
// (sürücünün UTC dönüşümüne takılmamak için). Kontrat: docs/kontratlar/gateway-openapi.yaml.
import { TakipHatasi } from './hatalar.js'

export const SAAT_DILIMI = process.env.EILAC_SAAT_DILIMI || 'Europe/Istanbul'

const YEREL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/
const OFSETLI = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/

function iki(n) {
  return String(n).padStart(2, '0')
}

// Date -> saat dilimindeki duvar saati "YYYY-MM-DDTHH:mm:ss"
export function yerelMetin(tarih, saatDilimi = SAAT_DILIMI) {
  const parcalar = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: saatDilimi,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(tarih)
      .map((p) => [p.type, p.value]),
  )
  return `${parcalar.year}-${parcalar.month}-${parcalar.day}T${parcalar.hour}:${parcalar.minute}:${parcalar.second}`
}

// İstemcinin gönderdiği zamanı veritabanı biçimine çevirir. Boş -> null (şimdiki zaman, SQL tarafında).
//   "2026-12-01T10:00" / "2026-12-01T10:00:00"   -> yerel saat kabul edilir
//   "2026-12-01T07:00:00Z" / "...+03:00"          -> SAAT_DILIMI'ne çevrilir
export function yerelZaman(metin, ad = 'zaman', saatDilimi = SAAT_DILIMI) {
  if (metin === undefined || metin === null || metin === '') return null
  if (typeof metin !== 'string') throw new TakipHatasi('GECERSIZ_ISTEK', `${ad} metin olmalıdır.`)
  const m = metin.match(YEREL)
  if (m) {
    const [, y, ay, g, s, dk, sn = '00'] = m
    const t = new Date(Date.UTC(+y, +ay - 1, +g, +s, +dk, +sn))
    const gecerli =
      t.getUTCFullYear() === +y && t.getUTCMonth() === +ay - 1 && t.getUTCDate() === +g && +s < 24 && +dk < 60 && +sn < 60
    if (!gecerli) throw new TakipHatasi('GECERSIZ_ISTEK', `Geçersiz ${ad}: ${metin}`)
    return `${y}-${ay}-${g}T${s}:${dk}:${iki(+sn)}`
  }
  if (OFSETLI.test(metin)) {
    const t = new Date(metin)
    if (Number.isNaN(t.getTime())) throw new TakipHatasi('GECERSIZ_ISTEK', `Geçersiz ${ad}: ${metin}`)
    return yerelMetin(t, saatDilimi)
  }
  throw new TakipHatasi('GECERSIZ_ISTEK', `${ad} "YYYY-MM-DDTHH:mm[:ss]" biçiminde olmalıdır.`)
}
