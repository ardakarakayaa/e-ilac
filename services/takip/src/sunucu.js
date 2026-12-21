// HTTP sunucusu: /saglik + REST uçları. Durumsuzdur; kalıcı veri src/veri/depo.js'tedir.
// depo enjekte edilir: gerçek -> src/veri/depo.js, test -> test/sahte-depo.js
import http from 'node:http'
import { randomUUID } from 'node:crypto'
import { takipIsleriOlustur } from './is/takip.js'
import { hataGovdesi, restOlustur } from './rest/yonlendirici.js'

const GOVDE_SINIRI = 16 * 1024
const KORELASYON_DESENI = /^[\w.:-]{1,64}$/

export function jsonLog(seviye, alanlar) {
  console.log(JSON.stringify({ zaman: new Date().toISOString(), servis: 'takip', seviye, ...alanlar }))
}

export function sunucuOlustur({ depo, log = jsonLog }) {
  if (!depo) throw new Error('sunucuOlustur: depo gerekli.')
  const takip = takipIsleriOlustur(depo)
  const restIsle = restOlustur(takip)

  const sunucu = http.createServer((req, res) => {
    const baslangic = Date.now()
    const gelen = req.headers['x-correlation-id']
    const korelasyonId = typeof gelen === 'string' && KORELASYON_DESENI.test(gelen) ? gelen : randomUUID()
    const url = new URL(req.url, 'http://localhost')
    const yol = url.pathname

    function jsonYanit(durum, govde, ekBaslik = {}) {
      res.writeHead(durum, { 'Content-Type': 'application/json; charset=utf-8', 'X-Correlation-Id': korelasyonId, ...ekBaslik })
      res.end(JSON.stringify(govde))
      log(durum >= 500 ? 'error' : 'info', { korelasyonId, metot: req.method, yol, durum, sureMs: Date.now() - baslangic })
    }
    const hataLogu = (seviye, e) => log(seviye, { korelasyonId, yol, hata: e?.message })

    if (req.method === 'GET' && yol === '/saglik') {
      takip
        .saglik()
        .then((s) => jsonYanit(200, { durum: 'hazir', servis: 'TakipServisi', sahip: 'Osman', ...s }))
        .catch((e) => {
          hataLogu('error', e)
          jsonYanit(503, { durum: 'hazir degil', servis: 'TakipServisi', sahip: 'Osman', veritabani: 'yok' })
        })
      return
    }

    const parcalar = []
    let boyut = 0
    let asildi = false
    req.on('data', (parca) => {
      boyut += parca.length
      if (boyut > GOVDE_SINIRI) {
        if (!asildi) {
          asildi = true
          jsonYanit(413, hataGovdesi(413, yol, 'GECERSIZ_ISTEK', 'İstek gövdesi 16 KB sınırını aşıyor.', korelasyonId), { Connection: 'close' })
        }
        return
      }
      parcalar.push(parca)
    })
    req.on('end', async () => {
      if (asildi) return
      try {
        const sonuc = await restIsle(
          {
            metot: req.method,
            yol,
            sorgu: url.searchParams,
            basliklar: req.headers,
            govdeMetni: Buffer.concat(parcalar).toString('utf8'),
            requestId: korelasyonId,
          },
          hataLogu,
        )
        if (sonuc) return jsonYanit(sonuc.durum, sonuc.govde, sonuc.baslik)
        return jsonYanit(404, hataGovdesi(404, yol, 'GECERSIZ_ISTEK', 'Böyle bir uç yok.', korelasyonId))
      } catch (e) {
        hataLogu('error', e)
        return jsonYanit(500, hataGovdesi(500, yol, 'SUNUCU_HATASI', 'Beklenmeyen bir hata oluştu.', korelasyonId))
      }
    })
  })
  return { sunucu, takip }
}
