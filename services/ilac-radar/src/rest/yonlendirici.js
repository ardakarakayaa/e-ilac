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
      GET: async ({ sorgu, kimlik }) => ({
        durum: 200,
        govde: await radar.talepHaritasi({ il: sorgu.get('il') ?? undefined, ilce: sorgu.get('ilce') ?? undefined }, kimlik),
      }),
    },
    {
      desen: /^\/muadil$/,
      GET: async ({ sorgu }) => ({
        durum: 200,
        govde: await radar.muadilOner({
          barkod: sorgu.get('barkod') ?? undefined,
          il: sorgu.get('il') ?? undefined,
          ilce: sorgu.get('ilce') ?? undefined,
          ...konum(sorgu),
        }),
      }),
    },
    {
      desen: /^\/ayirt$/,
      POST: async ({ govdeMetni, kimlik }) => {
        const { barkod, eczaneKodu, adet, hastaId, receteKalemId } = jsonGovde(govdeMetni)
        return { durum: 201, govde: await radar.ayirt({ barkod, eczaneKodu, adet, hastaId, receteKalemId }, kimlik) }
      },
    },
    {
      desen: /^\/ayirtmalar$/,
      GET: async ({ sorgu, kimlik }) => ({
        durum: 200,
        govde: await radar.hastaAyirtmaListesi({ hastaId: sayi(sorgu.get('hastaId')) }, kimlik),
      }),
    },
    {
      desen: /^\/haber-ver$/,
      GET: async ({ kimlik }) => ({ durum: 200, govde: await radar.haberVerListele(kimlik) }),
      POST: async ({ govdeMetni, kimlik }) => {
        const { barkod, il, ilce } = jsonGovde(govdeMetni)
        return { durum: 201, govde: await radar.haberVerKaydet({ barkod, il, ilce }, kimlik) }
      },
    },
    {
      desen: /^\/haber-ver\/([^/]+)\/iptal$/,
      POST: async ({ parametreler, kimlik }) => ({
        durum: 200,
        govde: await radar.haberVerIptalEt({ haberVerId: Number(parametreler[0]) }, kimlik),
      }),
    },
    {
      desen: /^\/ayirt\/([^/]+)$/,
      GET: async ({ sorgu, parametreler, kimlik }) => ({
        durum: 200,
        govde: await radar.ayirtmaDurum({ ayirtmaKodu: parametreler[0], hastaId: sayi(sorgu.get('hastaId')) }, kimlik),
      }),
    },
    {
      desen: /^\/ayirt\/([^/]+)\/iptal$/,
      POST: async ({ govdeMetni, parametreler, kimlik }) => {
        const { hastaId } = jsonGovde(govdeMetni)
        return { durum: 200, govde: await radar.ayirtmaIptal({ ayirtmaKodu: parametreler[0], hastaId }, kimlik) }
      },
    },
    // Eczaci tarafi: X-Kullanici-Rol = ECZACI ve ayirtmanin eczanesinde aktif calisan olmak gerekir.
    {
      desen: /^\/eczane\/ayirtmalar$/,
      GET: async ({ sorgu, kimlik }) => ({
        durum: 200,
        govde: await radar.eczaneAyirtmalari(kimlik, sorgu.get('eczaneKodu') ?? undefined),
      }),
    },
    {
      desen: /^\/eczaneler$/,
      GET: async ({ sorgu, kimlik }) => ({
        durum: 200,
        govde: await radar.eczaneListesi({ il: sorgu.get('il') ?? undefined }, kimlik),
      }),
      POST: async ({ govdeMetni, kimlik }) => {
        const govde = jsonGovde(govdeMetni)
        return { durum: 201, govde: await radar.eczaneEkle(govde, kimlik) }
      },
    },
    {
      desen: /^\/eczane\/stok$/,
      GET: async ({ sorgu, kimlik }) => ({
        durum: 200,
        govde: await radar.eczaneStokOku({
          barkod: sorgu.get('barkod') ?? undefined,
          eczaneKodu: sorgu.get('eczaneKodu') ?? undefined,
        }, kimlik),
      }),
      POST: async ({ govdeMetni, kimlik }) => {
        const { barkod, adet, eczaneKodu } = jsonGovde(govdeMetni)
        return { durum: 200, govde: await radar.eczaneStokGuncelle({ barkod, adet, eczaneKodu }, kimlik) }
      },
    },
    {
      desen: /^\/ayirt\/([^/]+)\/onayla$/,
      POST: async ({ parametreler, kimlik }) => ({ durum: 200, govde: await radar.ayirtmaOnayla({ ayirtmaKodu: parametreler[0] }, kimlik) }),
    },
    {
      desen: /^\/ayirt\/([^/]+)\/reddet$/,
      POST: async ({ parametreler, kimlik }) => ({ durum: 200, govde: await radar.ayirtmaReddet({ ayirtmaKodu: parametreler[0] }, kimlik) }),
    },
    {
      desen: /^\/ayirt\/([^/]+)\/teslim$/,
      POST: async ({ parametreler, kimlik }) => ({ durum: 200, govde: await radar.ayirtmaTeslimEt({ ayirtmaKodu: parametreler[0] }, kimlik) }),
    },
  ]
}

// Eslesen rota yoksa null doner (cagiran 404 verir). Donus: { durum, govde, baslik? }.
export function restOlustur(radar) {
  const tablo = rotalar(radar)
  return async function restIsle({ metot, yol, sorgu, govdeMetni, requestId, kimlik = null }, log = () => {}) {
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
      return await rota[metot]({ sorgu, govdeMetni, parametreler, kimlik })
    } catch (e) {
      const hata = hataCevir(e)
      if (hata !== e) log('error', e)
      return { durum: hata.http, govde: hataGovdesi(hata.http, yol, hata.kod, hata.message, requestId) }
    }
  }
}
