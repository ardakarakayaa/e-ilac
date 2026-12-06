import { sunucuOlustur } from '../src/sunucu.js'
import { sifirla } from '../src/veri/depo.js'

export const GLIFOR = '8699536090115'
export const GLUKOFEN = '8699525095015'
export const PAROL = '8699514010103'
export const CALPOL = '8699522520015'
export const AD_ALANI = 'http://eilac.local/ilacradar'

// Rastgele portta sunucu baslatir; her test oncesi bellekteki ornek durum sifirlanir.
export async function sunucuBaslat() {
  sifirla()
  const sunucu = sunucuOlustur({ log: () => {} })
  await new Promise((coz) => sunucu.listen(0, '127.0.0.1', coz))
  const taban = `http://127.0.0.1:${sunucu.address().port}`
  return { taban, kapat: () => new Promise((coz) => sunucu.close(coz)) }
}

export function soapZarfi(islem, alanlar) {
  const icerik = Object.entries(alanlar).map(([ad, deger]) => `<${ad}>${deger}</${ad}>`).join('')
  return `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><${islem} xmlns="${AD_ALANI}">${icerik}</${islem}></soap:Body></soap:Envelope>`
}

export async function soapCagir(taban, islem, alanlar) {
  const yanit = await fetch(`${taban}/soap`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: islem },
    body: soapZarfi(islem, alanlar),
  })
  return { durum: yanit.status, xml: await yanit.text() }
}

export const etiket = (xml, ad) => xml.match(new RegExp(`<${ad}>([^<]*)</${ad}>`))?.[1]
