// REST çerçevesi: rota tablosu eşleme, JSON gövde, kimlik başlıkları ve ortak hata gövdesi.
// services/takip/src/rest/yonlendirici.js ile aynı sözleşme. Kimlik yalnız gateway başlıklarından gelir
// (X-Kullanici-Id, X-Kullanici-Rol); gateway istemcinin gönderdiği aynı adlı başlıkları siler. Servis portu dışarı açılmamalıdır.
import { ServisHatasi, hataCevir } from '../is/hatalar.js'

const DURUM_METNI = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  409: 'Conflict',
  413: 'Payload Too Large',
  415: 'Unsupported Media Type',
  422: 'Unprocessable Entity',
  500: 'Internal Server Error',
  502: 'Bad Gateway',
  503: 'Service Unavailable',
}

export function hataGovdesi(durum, yol, kod, mesaj, requestId) {
  return { timestamp: new Date().toISOString(), path: yol, status: durum, error: DURUM_METNI[durum] ?? 'Error', kod, mesaj, requestId }
}

export function jsonGovde(govdeMetni) {
  if (!govdeMetni) return {}
  let girdi
  try {
    girdi = JSON.parse(govdeMetni)
  } catch {
    throw new ServisHatasi('GECERSIZ_ISTEK', 'Gövde geçerli JSON olmalıdır.')
  }
  if (girdi === null || typeof girdi !== 'object' || Array.isArray(girdi)) {
    throw new ServisHatasi('GECERSIZ_ISTEK', 'Gövde bir JSON nesnesi olmalıdır.')
  }
  return girdi
}

export function kullaniciOku(basliklar) {
  const id = basliklar['x-kullanici-id']
  if (typeof id !== 'string' || !/^[1-9]\d{0,9}$/.test(id) || Number(id) > 2147483647) {
    throw new ServisHatasi('KIMLIK_YOK', 'Kimlik bilgisi yok; istek gateway üzerinden gelmelidir.')
  }
  const rol = typeof basliklar['x-kullanici-rol'] === 'string' ? basliklar['x-kullanici-rol'].toUpperCase() : ''
  return { id: Number(id), rol }
}

const METOTLAR = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']

// tablo: [{ desen: RegExp, acik?: true (kimlik istemez), GET/POST/...: async ({ kullanici, p, sorgu, govdeMetni, basliklar, requestId }) => { durum, govde, baslik?, ham? } }]
// Eşleşen rota yoksa null döner (çağıran 404 verir).
export function restOlustur(tablo) {
  return async function restIsle({ metot, yol, sorgu, basliklar, govdeMetni, requestId }, log = () => {}) {
    let eslesme
    const rota = tablo.find((r) => {
      eslesme = yol.match(r.desen)
      return eslesme
    })
    if (!rota) return null
    let p
    try {
      p = eslesme.slice(1).map(decodeURIComponent)
    } catch {
      return { durum: 400, govde: hataGovdesi(400, yol, 'GECERSIZ_ISTEK', 'Yol parametresi geçersiz URL kodlaması içeriyor.', requestId) }
    }
    if (!rota[metot]) {
      const izinli = METOTLAR.filter((m) => rota[m]).join(', ')
      return {
        durum: 405,
        govde: hataGovdesi(405, yol, 'GECERSIZ_ISTEK', `Bu uç yalnız ${izinli} kabul eder.`, requestId),
        baslik: { Allow: izinli },
      }
    }
    try {
      const kullanici = rota.acik ? null : kullaniciOku(basliklar)
      return await rota[metot]({ kullanici, p, sorgu, govdeMetni, basliklar, requestId })
    } catch (e) {
      const hata = hataCevir(e)
      if (hata !== e) log('error', e)
      return { durum: hata.http, govde: hataGovdesi(hata.http, yol, hata.kod, hata.message, requestId) }
    }
  }
}
