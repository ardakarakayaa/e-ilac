// REST adaptörü: JSON <-> iş katmanı (takip.js). Yollar gateway'in /api/takip önekini kırptığı hâlidir.
// Kimlik yalnız gateway başlıklarından gelir (X-Kullanici-Id, X-Kullanici-Rol); gateway istemcinin
// gönderdiği aynı adlı başlıkları siler (KimlikBasligiFiltresi). Servis portu dışarı açılmamalıdır.
import { TakipHatasi, hataCevir } from '../is/hatalar.js'

const DURUM_METNI = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  409: 'Conflict',
  413: 'Payload Too Large',
  500: 'Internal Server Error',
  503: 'Service Unavailable',
}

export function hataGovdesi(durum, yol, kod, mesaj, requestId) {
  return { timestamp: new Date().toISOString(), path: yol, status: durum, error: DURUM_METNI[durum] ?? 'Error', kod, mesaj, requestId }
}

function jsonGovde(govdeMetni) {
  if (!govdeMetni) return {}
  let girdi
  try {
    girdi = JSON.parse(govdeMetni)
  } catch {
    throw new TakipHatasi('GECERSIZ_ISTEK', 'Gövde geçerli JSON olmalıdır.')
  }
  if (girdi === null || typeof girdi !== 'object' || Array.isArray(girdi)) {
    throw new TakipHatasi('GECERSIZ_ISTEK', 'Gövde bir JSON nesnesi olmalıdır.')
  }
  return girdi
}

function kullaniciOku(basliklar) {
  const id = basliklar['x-kullanici-id']
  if (typeof id !== 'string' || !/^[1-9]\d{0,9}$/.test(id) || Number(id) > 2147483647) {
    throw new TakipHatasi('KIMLIK_YOK', 'Kimlik bilgisi yok; istek gateway üzerinden gelmelidir.')
  }
  const rol = typeof basliklar['x-kullanici-rol'] === 'string' ? basliklar['x-kullanici-rol'].toUpperCase() : ''
  return { id: Number(id), rol }
}

function rotalar(takip) {
  return [
    {
      desen: /^\/hasta\/([^/]+)\/raporlu-ilaclar$/,
      GET: async ({ kullanici, p }) => ({ durum: 200, govde: await takip.raporluIlaclar({ kullanici, hastaId: p[0] }) }),
    },
    {
      desen: /^\/hasta\/([^/]+)\/vitaller$/,
      GET: async ({ kullanici, p, sorgu }) => ({ durum: 200, govde: await takip.vitaller({ kullanici, hastaId: p[0], sorgu }) }),
      POST: async ({ kullanici, p, govdeMetni }) => ({
        durum: 201,
        govde: await takip.vitalKaydet({ kullanici, hastaId: p[0], govde: jsonGovde(govdeMetni) }),
      }),
    },
    {
      // Gateway: /api/raporlar/** -> onek-kirp 1 -> /raporlar/** (ADMIN ve DOKTOR; gateway ve servis)
      desen: /^\/raporlar\/kpi$/,
      GET: async ({ kullanici, sorgu }) => ({ durum: 200, govde: await takip.kpi({ kullanici, sorgu }) }),
    },
    {
      desen: /^\/raporlar\/kpi\/yenile$/,
      POST: async ({ kullanici, govdeMetni }) => ({ durum: 200, govde: await takip.kpiYenile({ kullanici, govde: jsonGovde(govdeMetni) }) }),
    },
    {
      desen: /^\/raporlar\/olap$/,
      GET: async ({ kullanici }) => ({ durum: 200, govde: await takip.olap({ kullanici }) }),
    },
    {
      desen: /^\/recete\/([^/]+)\/kontrol$/,
      PUT: async ({ kullanici, p, govdeMetni }) => ({
        durum: 200,
        govde: await takip.kontrolGuncelle({ kullanici, receteId: p[0], govde: jsonGovde(govdeMetni) }),
      }),
    },
    {
      desen: /^\/recete\/([^/]+)\/rapor-uzat$/,
      POST: async ({ kullanici, p, govdeMetni }) => ({
        durum: 200,
        govde: await takip.raporUzat({ kullanici, receteId: p[0], govde: jsonGovde(govdeMetni) }),
      }),
    },
    {
      desen: /^\/doktor\/hastalar$/,
      GET: async ({ kullanici }) => ({ durum: 200, govde: await takip.doktorHastalari({ kullanici }) }),
    },
    {
      desen: /^\/bildirimler$/,
      GET: async ({ kullanici, sorgu }) => ({ durum: 200, govde: await takip.bildirimler({ kullanici, sorgu }) }),
    },
    {
      desen: /^\/bildirimler\/okundu$/,
      POST: async ({ kullanici }) => ({ durum: 200, govde: await takip.okundu({ kullanici }) }),
    },
    {
      desen: /^\/bildirimler\/([^/]+)\/okundu$/,
      POST: async ({ kullanici, p }) => ({ durum: 200, govde: await takip.okundu({ kullanici, bildirimId: p[0] }) }),
    },
    {
      // Gateway'de ayrıca ADMIN rolü ister (/api/takip/yonetim/**).
      desen: /^\/yonetim\/bildirim-uret$/,
      POST: async ({ kullanici }) => ({ durum: 200, govde: await takip.bildirimUret({ kullanici }) }),
    },
  ]
}

const METOTLAR = ['GET', 'POST', 'PUT']

// Eşleşen rota yoksa null döner (çağıran 404 verir). Dönüş: { durum, govde, baslik? }.
export function restOlustur(takip) {
  const tablo = rotalar(takip)
  return async function restIsle({ metot, yol, sorgu, basliklar, govdeMetni, requestId }, log = () => {}) {
    let p
    let eslesme
    const rota = tablo.find((r) => {
      eslesme = yol.match(r.desen)
      return eslesme
    })
    if (!rota) return null
    try {
      p = eslesme.slice(1).map(decodeURIComponent)
    } catch {
      // Bozuk yüzde kodlaması (ör. %E0%A4%A): istemci hatası, 500 değil.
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
      const kullanici = kullaniciOku(basliklar)
      return await rota[metot]({ kullanici, p, sorgu, govdeMetni })
    } catch (e) {
      const hata = hataCevir(e)
      if (hata !== e) log('error', e)
      return { durum: hata.http, govde: hataGovdesi(hata.http, yol, hata.kod, hata.message, requestId) }
    }
  }
}
