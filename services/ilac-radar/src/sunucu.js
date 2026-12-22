// HTTP sunucusu: /wsdl, /saglik, /soap (SOAP) ve REST uclari. Durumsuzdur; kalici veri src/veri/depo.js'tedir.
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { radarOlustur } from './is/radar.js'
import { istekBaglami } from './ortak/baglam.js'
import { hataGovdesi, restOlustur } from './rest/yonlendirici.js'
import { soapOlustur } from './soap/isleyici.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const wsdl = fs.readFileSync(path.join(here, '..', 'wsdl', 'ilacradar.wsdl'), 'utf8')

const GOVDE_SINIRI = 64 * 1024
const KORELASYON_DESENI = /^[\w.:-]{1,64}$/
const KULLANICI_ID_DESENI = /^[1-9]\d{0,9}$/

// Kimlik YALNIZ gateway'in ekledigi basliklardan okunur (gateway istemcinin gonderdigi ayni adli basliklari siler).
// Bu servis dogrudan internete/istemciye acik calistirilmamalidir: gateway disindan gelen basliklara guvenilemez.
// Gecersiz veya eksik X-Kullanici-Id -> null (kimlik gerektiren islemler KIMLIK_YOK / 401 doner).
function kimlikOku(basliklar) {
  const id = basliklar['x-kullanici-id']
  if (typeof id !== 'string' || !KULLANICI_ID_DESENI.test(id)) return null
  const rol = basliklar['x-kullanici-rol']
  return { kullaniciId: Number(id), rol: typeof rol === 'string' ? rol.slice(0, 20) : null }
}

export function jsonLog(seviye, alanlar) {
  console.log(JSON.stringify({ zaman: new Date().toISOString(), servis: 'ilacradar', seviye, ...alanlar }))
}

// depo: veri erisim arayuzu (gercek: src/veri/depo.js, test: test/sahte-depo.js)
export function sunucuOlustur({ depo, log = jsonLog }) {
  if (!depo) throw new Error('sunucuOlustur: depo gerekli.')
  const radar = radarOlustur(depo, { log })
  const soapIsle = soapOlustur(radar)
  const restIsle = restOlustur(radar)
  return http.createServer((req, res) => {
    const baslangic = Date.now()
    const gelen = req.headers['x-correlation-id']
    const korelasyonId = typeof gelen === 'string' && KORELASYON_DESENI.test(gelen) ? gelen : randomUUID()
    const url = new URL(req.url, 'http://localhost')
    const yol = url.pathname
    const kimlik = kimlikOku(req.headers)

    function yanitla(durum, tur, icerik, ekBaslik = {}) {
      res.writeHead(durum, { 'Content-Type': tur, 'X-Correlation-Id': korelasyonId, ...ekBaslik })
      res.end(icerik)
      log('info', { korelasyonId, kullaniciId: kimlik?.kullaniciId ?? null, metot: req.method, yol, durum, sureMs: Date.now() - baslangic })
    }
    const jsonYanit = (durum, govde, ekBaslik) => yanitla(durum, 'application/json; charset=utf-8', JSON.stringify(govde), ekBaslik)
    const hataLogu = (seviye, e) => log(seviye, { korelasyonId, yol, hata: e?.message })

    if (req.method === 'GET' && yol === '/wsdl') return yanitla(200, 'text/xml; charset=utf-8', wsdl)
    if (req.method === 'GET' && yol === '/saglik') {
      radar
        .saglik()
        .then((s) => jsonYanit(200, { durum: 'hazir', sahip: 'Burak', ...s }))
        .catch((e) => {
          hataLogu('error', e)
          jsonYanit(503, { durum: 'hazir degil', sahip: 'Burak', veritabani: 'yok' })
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
          jsonYanit(413, hataGovdesi(413, yol, 'GECERSIZ_ISTEK', 'Istek govdesi 64 KB sinirini asiyor.', korelasyonId), { Connection: 'close' })
        }
        return
      }
      parcalar.push(parca)
    })
    req.on('end', () => istekBaglami.run({ korelasyonId }, async () => {
      if (asildi) return
      const govdeMetni = Buffer.concat(parcalar).toString('utf8')
      try {
        if (req.method === 'POST' && yol === '/soap') {
          const { durum, xml } = await soapIsle(govdeMetni, hataLogu, kimlik)
          return yanitla(durum, 'text/xml; charset=utf-8', xml)
        }
        const sonuc = await restIsle({ metot: req.method, yol, sorgu: url.searchParams, govdeMetni, requestId: korelasyonId, kimlik }, hataLogu)
        if (sonuc) return jsonYanit(sonuc.durum, sonuc.govde, sonuc.baslik)
        return jsonYanit(404, hataGovdesi(404, yol, 'GECERSIZ_ISTEK', 'Boyle bir uc yok.', korelasyonId))
      } catch (e) {
        hataLogu('error', e)
        return jsonYanit(500, hataGovdesi(500, yol, 'SUNUCU_HATASI', 'Beklenmeyen bir hata olustu.', korelasyonId))
      }
    }))
  })
}
