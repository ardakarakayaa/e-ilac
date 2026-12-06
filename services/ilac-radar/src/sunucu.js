// HTTP sunucusu: /wsdl, /saglik, /soap (SOAP) ve REST uclari. Durumsuzdur; kalici veri src/veri/depo.js'tedir.
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { hataGovdesi, restIsle } from './rest/yonlendirici.js'
import { soapIsle } from './soap/isleyici.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const wsdl = fs.readFileSync(path.join(here, '..', 'wsdl', 'ilacradar.wsdl'), 'utf8')

const GOVDE_SINIRI = 64 * 1024
const KORELASYON_DESENI = /^[\w.:-]{1,64}$/

function jsonLog(seviye, alanlar) {
  console.log(JSON.stringify({ zaman: new Date().toISOString(), servis: 'ilacradar', seviye, ...alanlar }))
}

export function sunucuOlustur({ log = jsonLog } = {}) {
  return http.createServer((req, res) => {
    const baslangic = Date.now()
    const gelen = req.headers['x-correlation-id']
    const korelasyonId = typeof gelen === 'string' && KORELASYON_DESENI.test(gelen) ? gelen : randomUUID()
    const url = new URL(req.url, 'http://localhost')
    const yol = url.pathname

    function yanitla(durum, tur, icerik, ekBaslik = {}) {
      res.writeHead(durum, { 'Content-Type': tur, 'X-Correlation-Id': korelasyonId, ...ekBaslik })
      res.end(icerik)
      log('info', { korelasyonId, metot: req.method, yol, durum, sureMs: Date.now() - baslangic })
    }
    const jsonYanit = (durum, govde, ekBaslik) => yanitla(durum, 'application/json; charset=utf-8', JSON.stringify(govde), ekBaslik)
    const hataLogu = (seviye, e) => log(seviye, { korelasyonId, yol, hata: e?.message })

    if (req.method === 'GET' && yol === '/wsdl') return yanitla(200, 'text/xml; charset=utf-8', wsdl)
    if (req.method === 'GET' && yol === '/saglik') return jsonYanit(200, { durum: 'hazir', sahip: 'Burak' })

    const parcalar = []
    let boyut = 0
    let asildi = false
    req.on('data', (parca) => {
      boyut += parca.length
      if (boyut > GOVDE_SINIRI) {
        if (!asildi) {
          asildi = true
          jsonYanit(413, hataGovdesi(413, yol, 'GECERSIZ_ISTEK', 'Istek govdesi 64 KB sinirini asiyor.', korelasyonId), { Connection: 'close' })
        }
        return
      }
      parcalar.push(parca)
    })
    req.on('end', () => {
      if (asildi) return
      const govdeMetni = Buffer.concat(parcalar).toString('utf8')
      try {
        if (req.method === 'POST' && yol === '/soap') {
          const { durum, xml } = soapIsle(govdeMetni, hataLogu)
          return yanitla(durum, 'text/xml; charset=utf-8', xml)
        }
        const sonuc = restIsle({ metot: req.method, yol, sorgu: url.searchParams, govdeMetni, requestId: korelasyonId }, hataLogu)
        if (sonuc) return jsonYanit(sonuc.durum, sonuc.govde, sonuc.baslik)
        return jsonYanit(404, hataGovdesi(404, yol, 'GECERSIZ_ISTEK', 'Boyle bir uc yok.', korelasyonId))
      } catch (e) {
        hataLogu('error', e)
        return jsonYanit(500, hataGovdesi(500, yol, 'SUNUCU_HATASI', 'Beklenmeyen bir hata olustu.', korelasyonId))
      }
    })
  })
}
