// Eczane stok servisine SOAP istemcisi (kontrat: wsdl/eczane-stok.wsdl). Hata durumunda Error firlatir;
// hangi eczanenin atlanacagina/hataya cevrilecegine cagiran (stokKaynagi.js) karar verir.
import { alan, kacis } from '../soap/xml.js'

const AD_ALANI = 'http://eilac.local/eczanestok'
const YANIT_SINIRI = 16 * 1024

export async function eczaneStokSorgula({ adres, eczaneKodu, barkod, korelasyonId, zamanAsimiMs, fetchFn = fetch }) {
  const govde =
    `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>` +
    `<StokSorgula xmlns="${AD_ALANI}"><barkod>${kacis(barkod)}</barkod></StokSorgula></soap:Body></soap:Envelope>`
  const basliklar = { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: 'StokSorgula' }
  if (korelasyonId) basliklar['X-Correlation-Id'] = korelasyonId
  const yanit = await fetchFn(adres, { method: 'POST', headers: basliklar, body: govde, signal: AbortSignal.timeout(zamanAsimiMs) })
  const xml = await yanit.text()
  if (xml.length > YANIT_SINIRI) throw new Error('Eczane yaniti cok buyuk.')
  if (!yanit.ok) throw new Error(`Eczane servisi hata dondurdu (HTTP ${yanit.status}${alan(xml, 'kod') ? `, ${alan(xml, 'kod')}` : ''}).`)
  const adet = Number(alan(xml, 'adet'))
  if (alan(xml, 'eczaneKodu') !== eczaneKodu || alan(xml, 'barkod') !== barkod || !Number.isInteger(adet) || adet < 0) {
    throw new Error('Eczane yaniti kontrata uymuyor.')
  }
  return adet
}

export async function eczaneStokDus({ adres, eczaneKodu, barkod, adet, korelasyonId, zamanAsimiMs, fetchFn = fetch }) {
  const govde =
    `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>` +
    `<StokDus xmlns="${AD_ALANI}"><barkod>${kacis(barkod)}</barkod><adet>${Number(adet)}</adet></StokDus></soap:Body></soap:Envelope>`
  const basliklar = { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: 'StokDus' }
  if (korelasyonId) basliklar['X-Correlation-Id'] = korelasyonId
  const yanit = await fetchFn(adres, { method: 'POST', headers: basliklar, body: govde, signal: AbortSignal.timeout(zamanAsimiMs) })
  const xml = await yanit.text()
  if (xml.length > YANIT_SINIRI) throw new Error('Eczane yaniti cok buyuk.')
  if (!yanit.ok) throw new Error(`Eczane servisi hata dondurdu (HTTP ${yanit.status}${alan(xml, 'kod') ? `, ${alan(xml, 'kod')}` : ''}).`)
  const sonraki = Number(alan(xml, 'adet'))
  if (alan(xml, 'eczaneKodu') !== eczaneKodu || alan(xml, 'barkod') !== barkod || !Number.isInteger(sonraki) || sonraki < 0) {
    throw new Error('Eczane yaniti kontrata uymuyor.')
  }
  return sonraki
}

export async function eczaneStokGuncelle({ adres, eczaneKodu, barkod, adet, korelasyonId, zamanAsimiMs, fetchFn = fetch }) {
  const govde =
    `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>` +
    `<StokGuncelle xmlns="${AD_ALANI}"><barkod>${kacis(barkod)}</barkod><adet>${Number(adet)}</adet></StokGuncelle></soap:Body></soap:Envelope>`
  const basliklar = { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: 'StokGuncelle' }
  if (korelasyonId) basliklar['X-Correlation-Id'] = korelasyonId
  const yanit = await fetchFn(adres, { method: 'POST', headers: basliklar, body: govde, signal: AbortSignal.timeout(zamanAsimiMs) })
  const xml = await yanit.text()
  if (xml.length > YANIT_SINIRI) throw new Error('Eczane yaniti cok buyuk.')
  if (!yanit.ok) throw new Error(`Eczane servisi hata dondurdu (HTTP ${yanit.status}${alan(xml, 'kod') ? `, ${alan(xml, 'kod')}` : ''}).`)
  const sonraki = Number(alan(xml, 'adet'))
  if (alan(xml, 'eczaneKodu') !== eczaneKodu || alan(xml, 'barkod') !== barkod || !Number.isInteger(sonraki) || sonraki < 0) {
    throw new Error('Eczane yaniti kontrata uymuyor.')
  }
  return sonraki
}
