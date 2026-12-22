// Kayit defteri HTTP arayuzu (kontrat: openapi/kayit-defteri.yaml). Yalniz yerel agda calistirilir.
import http from 'node:http'
import { hataGovdesi } from '../rest/yonlendirici.js'
import { govdeOku, jsonLogOlustur, korelasyonIdAl } from '../ortak/http.js'
import { KayitHatasi, kayitDefteriOlustur } from './kayitDefteri.js'

const GOVDE_SINIRI = 8 * 1024
const DURUM_METNI = { 400: 'Bad Request', 404: 'Not Found', 405: 'Method Not Allowed', 413: 'Payload Too Large', 500: 'Internal Server Error', 503: 'Service Unavailable' }

export function kayitSunucuOlustur({ defter = kayitDefteriOlustur(), log = jsonLogOlustur('kayit-defteri') } = {}) {
  return http.createServer(async (req, res) => {
    const baslangic = Date.now()
    const korelasyonId = korelasyonIdAl(req.headers)
    const url = new URL(req.url, 'http://localhost')
    const yol = url.pathname
    const yanitla = (durum, govde, ek = {}) => {
      res.writeHead(durum, { 'Content-Type': 'application/json; charset=utf-8', 'X-Correlation-Id': korelasyonId, ...ek })
      res.end(govde === undefined ? undefined : JSON.stringify(govde))
      log('info', { korelasyonId, metot: req.method, yol, durum, sureMs: Date.now() - baslangic })
    }
    const hata = (durum, kod, mesaj) => yanitla(durum, { ...hataGovdesi(durum, yol, kod, mesaj, korelasyonId), error: DURUM_METNI[durum] })

    const rotalar = {
      '/saglik': { GET: () => yanitla(200, { durum: 'hazir', sahip: 'Burak', kayitSayisi: defter.sayi() }) },
      '/bul': {
        GET: () => {
          const il = url.searchParams.get('il') ?? undefined
          const eczaneKodu = url.searchParams.get('eczaneKodu') ?? undefined
          yanitla(200, { eczaneler: defter.bul({ il, eczaneKodu }) })
        },
      },
      '/yayinla': {
        POST: (govde) => {
          const { kayit, yeni } = defter.yayinla(govde)
          log('info', { olay: yeni ? 'yayinlandi' : 'yenilendi', korelasyonId, eczaneKodu: kayit.eczaneKodu })
          yanitla(yeni ? 201 : 200, kayit)
        },
      },
      '/canlilik': {
        POST: (govde) => {
          if (defter.canlilik(govde?.eczaneKodu)) return yanitla(204)
          hata(404, 'KAYIT_YOK', 'Bu eczane kayitli degil (veya suresi doldu); yeniden yayinlayin.')
        },
      },
      '/kaldir': {
        POST: (govde) => {
          if (defter.kaldir(govde?.eczaneKodu)) log('info', { olay: 'kaldirildi', korelasyonId, eczaneKodu: govde.eczaneKodu })
          yanitla(204)
        },
      },
    }

    try {
      const rota = Object.hasOwn(rotalar, yol) ? rotalar[yol] : null
      if (!rota) return hata(404, 'GECERSIZ_ISTEK', 'Boyle bir uc yok.')
      if (!rota[req.method]) {
        const izinli = Object.keys(rota)[0]
        res.setHeader('Allow', izinli)
        return hata(405, 'GECERSIZ_ISTEK', `Bu uc yalniz ${izinli} kabul eder.`)
      }
      let govde
      if (req.method === 'POST') {
        const metin = await govdeOku(req, GOVDE_SINIRI)
        if (metin === null) return hata(413, 'GECERSIZ_ISTEK', 'Istek govdesi 8 KB sinirini asiyor.')
        try {
          govde = JSON.parse(metin)
        } catch {
          return hata(400, 'GECERSIZ_ISTEK', 'Govde gecerli bir JSON olmalidir.')
        }
      }
      return rota[req.method](govde)
    } catch (e) {
      if (e instanceof KayitHatasi) return hata(e.durum, e.kod, e.message)
      log('error', { korelasyonId, yol, hata: e?.message })
      if (!res.headersSent) hata(500, 'SUNUCU_HATASI', 'Beklenmeyen bir hata olustu.')
    }
  })
}
