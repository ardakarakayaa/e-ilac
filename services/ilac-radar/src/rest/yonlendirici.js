// REST adaptoru (on yuz icin): JSON <-> is katmani (radar.js). SOAP ile ayni is katmanini
// paylasir; hata eslemesi is/hatalar.js'teki ortak tablodan yapilir.
import { RadarHatasi, hataCevir } from '../is/hatalar.js'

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

function jsonGovde(govdeMetni) {
  let girdi
  try {
    girdi = JSON.parse(govdeMetni)
  } catch {
    throw new RadarHatasi('GECERSIZ_ISTEK', 'Govde gecerli JSON olmalidir.')
  }
  if (girdi === null || typeof girdi !== 'object' || Array.isArray(girdi)) {
    throw new RadarHatasi('GECERSIZ_ISTEK', 'Govde bir JSON nesnesi olmalidir.')
  }
  return girdi
}

const konum = (sorgu) => ({ enlem: sayi(sorgu.get('enlem')), boylam: sayi(sorgu.get('boylam')) })

// Kimlik yalniz gateway'in dogrulanmis JWT'den yazdigi X-Kullanici-Id basligindan gelir.
// Gateway istemcinin gonderdigi ayni adli basligi siler. Servis portu disari acilmamalidir.
export function kullaniciIdOku(basliklar = {}) {
  const id = basliklar['x-kullanici-id']
  if (typeof id !== 'string' || !/^[1-9]\d{0,9}$/.test(id) || Number(id) > 2147483647) return undefined
  return Number(id)
}

// Yol parametreli rotalar icin her rota bir desendir; ilk eslesen kullanilir.
function rotalar(radar) {
  return [
    {
      desen: /^\/stok$/,
      GET: async ({ sorgu }) => ({
        durum: 200,
        govde: await radar.stokSorgula({
          barkod: sorgu.get('barkod') ?? undefined,
          il: sorgu.get('il') ?? undefined,
          ilce: sorgu.get('ilce') ?? undefined,
          ...konum(sorgu),
        }),
      }),
    },
    {
      // Yalniz REST: on yuzun okudugu harita (dbo.vw_KarsilanmayanTalepHaritasi); SOAP kontratinda yok.
      desen: /^\/talep-haritasi$/,
      GET: async ({ sorgu }) => ({
        durum: 200,
        govde: await radar.talepHaritasi({ il: sorgu.get('il') ?? undefined, ilce: sorgu.get('ilce') ?? undefined }),
      }),
    },
    {
      desen: /^\/muadil$/,
      GET: async ({ sorgu }) => ({
        durum: 200,
        govde: await radar.muadilOner({ barkod: sorgu.get('barkod') ?? undefined, il: sorgu.get('il') ?? undefined, ...konum(sorgu) }),
      }),
    },
    {
      desen: /^\/ayirt$/,
      POST: async ({ govdeMetni, kullaniciId }) => {
        const { barkod, eczaneKodu, adet, hastaId } = jsonGovde(govdeMetni)
        return { durum: 201, govde: await radar.ayirt({ barkod, eczaneKodu, adet, hastaId, kullaniciId }) }
      },
    },
    {
      desen: /^\/ayirt\/([^/]+)$/,
      GET: async ({ sorgu, parametreler, kullaniciId }) => ({
        durum: 200,
        govde: await radar.ayirtmaDurum({ ayirtmaKodu: parametreler[0], hastaId: sayi(sorgu.get('hastaId')), kullaniciId }),
      }),
    },
    {
      desen: /^\/ayirt\/([^/]+)\/iptal$/,
      POST: async ({ govdeMetni, parametreler, kullaniciId }) => {
        const { hastaId } = jsonGovde(govdeMetni)
        return { durum: 200, govde: await radar.ayirtmaIptal({ ayirtmaKodu: parametreler[0], hastaId, kullaniciId }) }
      },
    },
  ]
}

// Eslesen rota yoksa null doner (cagiran 404 verir). Donus: { durum, govde, baslik? }.
export function restOlustur(radar) {
  const tablo = rotalar(radar)
  return async function restIsle({ metot, yol, sorgu, govdeMetni, requestId, basliklar }, log = () => {}) {
    const kullaniciId = kullaniciIdOku(basliklar)
    let parametreler
    const rota = tablo.find((r) => {
      const m = yol.match(r.desen)
      parametreler = m ? m.slice(1).map(decodeURIComponent) : undefined
      return m
    })
    if (!rota) return null
    if (!rota[metot]) {
      const izinli = ['GET', 'POST'].filter((m) => rota[m]).join(', ')
      return {
        durum: 405,
        govde: hataGovdesi(405, yol, 'GECERSIZ_ISTEK', `Bu uc yalniz ${izinli} kabul eder.`, requestId),
        baslik: { Allow: izinli },
      }
    }
    try {
      return await rota[metot]({ sorgu, govdeMetni, parametreler, kullaniciId })
    } catch (e) {
      const hata = hataCevir(e)
      if (hata !== e) log('error', e)
      return { durum: hata.http, govde: hataGovdesi(hata.http, yol, hata.kod, hata.message, requestId) }
    }
  }
}
