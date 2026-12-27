import { sunucuOlustur } from '../src/sunucu.js'
import { yerelStokYenile } from '../src/veri/stokKaynagi.js'
import { sahteDepoOlustur } from './sahte-depo.js'

process.env.RADAR_STOK_KALICI = '0'

export const GLIFOR = '8699569090717'
export const GLUKOFEN = '8699525095015'
export const PAROL = '8699514010103'
export const CALPOL = '8699522520015'
export const AD_ALANI = 'http://eilac.local/ilacradar'
// database/08_ornek_veri.sql kullanicilari (X-Kullanici-Id = dbo.Kullanici.KullaniciId)
export const ADMIN = 1
export const AYSE = 2 // Hasta 1
export const MEHMET = 3 // Hasta 4; Hasta 1'in yakini (ilac ekleme yetkili)
export const DOKTOR = 4 // KullaniciId; kendi Hasta kaydi 26 ile olusur
export const ELIF = 5 // Hasta 2; Hasta 3'un yakini
export const ECZACI1 = 6 // eczaci@eilac.local: ECZ-45-001'de aktif, ECZ-45-002'de pasif (gecmis)
export const ECZACI2 = 7 // eczaci2@eilac.local: ECZ-45-001'de aktif

// Gateway'in ekledigi kimlik basligi. kimlik null ise baslik eklenmez.
// rol verilirse X-Kullanici-Rol da eklenir (gateway JWT'deki rolu boyle aktarir).
export const kimlikBasligi = (kimlik, rol) =>
  kimlik === null ? {} : { 'X-Kullanici-Id': String(kimlik), ...(rol ? { 'X-Kullanici-Rol': rol } : {}) }

// Rastgele portta, sahte depoyla sunucu baslatir. Her cagri yeni (sifir) durumla baslar.
export async function sunucuBaslat(depo = sahteDepoOlustur()) {
  yerelStokYenile()
  const sunucu = sunucuOlustur({ depo, log: () => {} })
  await new Promise((coz) => sunucu.listen(0, '127.0.0.1', coz))
  const taban = `http://127.0.0.1:${sunucu.address().port}`
  return { taban, depo, kapat: () => new Promise((coz) => sunucu.close(coz)) }
}

export function soapZarfi(islem, alanlar) {
  const icerik = Object.entries(alanlar).map(([ad, deger]) => `<${ad}>${deger}</${ad}>`).join('')
  return `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><${islem} xmlns="${AD_ALANI}">${icerik}</${islem}></soap:Body></soap:Envelope>`
}

export async function soapCagir(taban, islem, alanlar, kimlik = AYSE, rol) {
  const yanit = await fetch(`${taban}/soap`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: islem, ...kimlikBasligi(kimlik, rol) },
    body: soapZarfi(islem, alanlar),
  })
  return { durum: yanit.status, xml: await yanit.text() }
}

export const etiket = (xml, ad) => xml.match(new RegExp(`<${ad}>([^<]*)</${ad}>`))?.[1]
