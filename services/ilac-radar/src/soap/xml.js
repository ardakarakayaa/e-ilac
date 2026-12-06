// SOAP 1.1 yardimcilari: zarf, kacis, alan okuma, soap:Fault.
export const AD_ALANI = 'http://eilac.local/ilacradar'

const KACIS = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }

export function kacis(deger) {
  return String(deger).replace(/[&<>"']/g, (c) => KACIS[c])
}

function kacisCoz(deger) {
  return deger
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&')
}

// Duz (ic ice olmayan) istek elemaninin metnini dondurur; yoksa undefined.
export function alan(xml, ad) {
  const m = xml.match(new RegExp(`<(?:[\\w.-]+:)?${ad}(?:\\s[^>]*)?>([^<]*)</(?:[\\w.-]+:)?${ad}>`))
  return m ? kacisCoz(m[1]).trim() : undefined
}

// <soap:Body> icindeki ilk elemanin yerel adi.
export function islemAdi(xml) {
  const m = xml.match(/<(?:[\w.-]+:)?Body\b[^>]*>\s*<(?:[\w.-]+:)?([\w.-]+)/)
  return m ? m[1] : undefined
}

// Deger null/undefined ise eleman uretilmez (minOccurs="0").
export function el(ad, deger) {
  return deger === null || deger === undefined ? '' : `<${ad}>${kacis(deger)}</${ad}>`
}

export function zarf(govde) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>${govde}</soap:Body>
</soap:Envelope>`
}

export function fault(faultKodu, kod, mesaj) {
  return zarf(
    `<soap:Fault><faultcode>${faultKodu}</faultcode><faultstring>${kacis(mesaj)}</faultstring>` +
      `<detail><IlacRadarHata xmlns="${AD_ALANI}">${el('kod', kod)}${el('mesaj', mesaj)}</IlacRadarHata></detail></soap:Fault>`,
  )
}
