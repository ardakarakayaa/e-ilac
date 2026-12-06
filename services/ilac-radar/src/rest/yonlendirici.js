// REST adaptoru (on yuz icin): JSON <-> is katmani (radar.js). SOAP ile ayni is katmanini
// paylasir; hata eslemesi is/hatalar.js'teki ortak tablodan yapilir.
import { RadarHatasi, hataCevir } from '../is/hatalar.js'
import * as radar from '../is/radar.js'

const DURUM_METNI = { 400: 'Bad Request', 404: 'Not Found', 405: 'Method Not Allowed', 409: 'Conflict', 413: 'Payload Too Large', 500: 'Internal Server Error' }

function sayi(metin) {
  return metin === null || metin === '' ? undefined : Number(metin)
}

export function hataGovdesi(durum, yol, kod, mesaj, requestId) {
  return {
    timestamp: new Date().toISOString(),
    path: yol,
    status: durum,
    error: DURUM_METNI[durum] ?? 'Error',
    kod,
    mesaj,
    requestId,
  }
}

const ROTALAR = {
  '/stok': {
    GET: ({ sorgu }) => ({
      durum: 200,
      govde: radar.stokSorgula({
        barkod: sorgu.get('barkod') ?? undefined,
        il: sorgu.get('il') ?? undefined,
        enlem: sayi(sorgu.get('enlem')),
        boylam: sayi(sorgu.get('boylam')),
      }),
    }),
  },
  '/muadil': {
    GET: ({ sorgu }) => ({
      durum: 200,
      govde: radar.muadilOner({
        barkod: sorgu.get('barkod') ?? undefined,
        il: sorgu.get('il') ?? undefined,
        enlem: sayi(sorgu.get('enlem')),
        boylam: sayi(sorgu.get('boylam')),
      }),
    }),
  },
  '/ayirt': {
    POST: ({ govdeMetni }) => {
      let girdi
      try {
        girdi = JSON.parse(govdeMetni)
      } catch {
        throw new RadarHatasi('GECERSIZ_ISTEK', 'Govde gecerli JSON olmalidir.')
      }
      if (girdi === null || typeof girdi !== 'object' || Array.isArray(girdi)) {
        throw new RadarHatasi('GECERSIZ_ISTEK', 'Govde bir JSON nesnesi olmalidir.')
      }
      const { barkod, eczaneKodu, adet, hastaId } = girdi
      return { durum: 201, govde: radar.ayirt({ barkod, eczaneKodu, adet, hastaId }) }
    },
  },
}

// Eslesen rota yoksa null doner (cagiran 404 verir). Donus: { durum, govde, baslik? }.
export function restIsle({ metot, yol, sorgu, govdeMetni, requestId }, log = () => {}) {
  const rota = ROTALAR[yol]
  if (!rota) return null
  if (!rota[metot]) {
    const izinli = Object.keys(rota).join(', ')
    return {
      durum: 405,
      govde: hataGovdesi(405, yol, 'GECERSIZ_ISTEK', `Bu uc yalniz ${izinli} kabul eder.`, requestId),
      baslik: { Allow: izinli },
    }
  }
  try {
    return rota[metot]({ sorgu, govdeMetni })
  } catch (e) {
    const hata = hataCevir(e)
    if (hata !== e) log('error', e)
    return { durum: hata.http, govde: hataGovdesi(hata.http, yol, hata.kod, hata.message, requestId) }
  }
}
