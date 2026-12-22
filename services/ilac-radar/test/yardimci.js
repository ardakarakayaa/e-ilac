import { sunucuOlustur } from '../src/sunucu.js'
import { sahteDepoOlustur } from './sahte-depo.js'

export const GLIFOR = '8699569090717'
export const GLUKOFEN = '8699525095015'
export const PAROL = '8699514010103'
export const CALPOL = '8699522520015'
export const AD_ALANI = 'http://eilac.local/ilacradar'

// Rastgele portta, sahte depoyla sunucu baslatir. Her cagri yeni (sifir) durumla baslar.
export async function sunucuBaslat(depo = sahteDepoOlustur()) {
  const sunucu = sunucuOlustur({ depo, log: () => {} })
  await new Promise((coz) => sunucu.listen(0, '127.0.0.1', coz))
  const taban = `http://127.0.0.1:${sunucu.address().port}`
  return { taban, depo, kapat: () => new Promise((coz) => sunucu.close(coz)) }
}

export function soapZarfi(islem, alanlar) {
  const icerik = Object.entries(alanlar).map(([ad, deger]) => `<${ad}>${deger}</${ad}>`).join('')
  return `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><${islem} xmlns="${AD_ALANI}">${icerik}</${islem}></soap:Body></soap:Envelope>`
}

// Gateway'in dogrulanmis JWT'den yazdigi kimlik basligi. Varsayilan kullanici 1 (ADMIN):
// ornek verideki tum hastalara erisir. Kimliksiz istek icin kullaniciId: null verilir.
export const ADMIN_KIMLIK = { 'X-Kullanici-Id': '1', 'X-Kullanici-Rol': 'ADMIN' }

export function kimlikBasligi(kullaniciId) {
  if (kullaniciId === null) return {}
  if (kullaniciId === undefined) return ADMIN_KIMLIK
  return { 'X-Kullanici-Id': String(kullaniciId) }
}

export async function soapCagir(taban, islem, alanlar, kullaniciId) {
  const yanit = await fetch(`${taban}/soap`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: islem, ...kimlikBasligi(kullaniciId) },
    body: soapZarfi(islem, alanlar),
  })
  return { durum: yanit.status, xml: await yanit.text() }
}

export const etiket = (xml, ad) => xml.match(new RegExp(`<${ad}>([^<]*)</${ad}>`))?.[1]
