// HTTP sunucusu: /saglik + REST uçları. Durumsuzdur; kalıcı veri src/veri/depo.js'tedir.
// Bağımlılıklar enjekte edilir: gerçek -> src/veri/depo.js, test -> test/sahte-depo.js
import http from 'node:http'
import { randomUUID } from 'node:crypto'
import { AYAR, islerOlustur } from './is/isler.js'
import { hataGovdesi, restOlustur } from './rest/cerceve.js'
import { rotalar } from './rest/yonlendirici.js'

const KORELASYON_DESENI = /^[\w.:-]{1,64}$/

export function jsonLog(seviye, alanlar) {
  console.log(JSON.stringify({ zaman: new Date().toISOString(), servis: AYAR.logAdi, seviye, ...alanlar }))
}

export function sunucuOlustur({ log = jsonLog, ...bagimliliklar }) {
  if (!bagimliliklar.depo) throw new Error('sunucuOlustur: depo gerekli.')
  const isler = islerOlustur(bagimliliklar)
  const restIsle = restOlustur(rotalar(isler))

  const sunucu = http.createServer((req, res) => {
    const baslangic = Date.now()
    const gelen = req.headers['x-correlation-id']
    const korelasyonId = typeof gelen === 'string' && KORELASYON_DESENI.test(gelen) ? gelen : randomUUID()
    const url = new URL(req.url, 'http://localhost')
    const yol = url.pathname
    const sinir = AYAR.govdeSiniri(yol)

    function yanit(durum, govde, ekBaslik = {}) {
      if (typeof govde === 'string') {
        res.writeHead(durum, { 'X-Correlation-Id': korelasyonId, ...ekBaslik })
        res.end(govde)
      } else {
        res.writeHead(durum, { 'Content-Type': 'application/json; charset=utf-8', 'X-Correlation-Id': korelasyonId, ...ekBaslik })
        res.end(JSON.stringify(govde))
      }
      log(durum >= 500 ? 'error' : 'info', { korelasyonId, metot: req.method, yol, durum, sureMs: Date.now() - baslangic })
    }
    const hataLogu = (seviye, e) => log(seviye, { korelasyonId, yol, hata: e?.message })

    if (req.method === 'GET' && yol === '/saglik') {
      isler
        .saglik()
        .then((s) => yanit(200, { durum: 'hazir', servis: AYAR.servisAdi, sahip: AYAR.sahip, ...s }))
        .catch((e) => {
          hataLogu('error', e)
          yanit(503, { durum: 'hazir degil', servis: AYAR.servisAdi, sahip: AYAR.sahip, veritabani: 'yok' })
        })
      return
    }

    const parcalar = []
    let boyut = 0
    let asildi = false
    req.on('data', (parca) => {
      boyut += parca.length
      if (boyut > sinir) {
        if (!asildi) {
          asildi = true
          const kb = Math.round(sinir / 1024)
          yanit(413, hataGovdesi(413, yol, 'GECERSIZ_ISTEK', `İstek gövdesi ${kb} KB sınırını aşıyor.`, korelasyonId), { Connection: 'close' })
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
        if (sonuc) return yanit(sonuc.durum, sonuc.govde, sonuc.baslik)
        return yanit(404, hataGovdesi(404, yol, 'GECERSIZ_ISTEK', 'Böyle bir uç yok.', korelasyonId))
      } catch (e) {
        hataLogu('error', e)
        return yanit(500, hataGovdesi(500, yol, 'SUNUCU_HATASI', 'Beklenmeyen bir hata oluştu.', korelasyonId))
      }
    })
  })
  return { sunucu, isler }
}
