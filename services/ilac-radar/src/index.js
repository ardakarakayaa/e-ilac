import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const eczaneler = JSON.parse(fs.readFileSync(path.join(here, '..', 'data', 'eczaneler.json'), 'utf8'))
const wsdl = fs.readFileSync(path.join(here, '..', 'wsdl', 'ilacradar.wsdl'), 'utf8')
const rezervasyonlar = []

function alan(xml, ad) {
  const re = new RegExp(`<(?:\\w+:)?${ad}>([^<]*)</(?:\\w+:)?${ad}>`, 'i')
  const m = xml.match(re)
  return m ? m[1].trim() : ''
}

function kacis(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

function zarf(govde) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>${govde}</soap:Body>
</soap:Envelope>`
}

function stokSorgula(xml) {
  const barkod = alan(xml, 'barkod')
  const il = alan(xml, 'il') || 'Manisa'
  const liste = eczaneler
    .filter((e) => e.il.toLocaleLowerCase('tr-TR') === il.toLocaleLowerCase('tr-TR'))
    .map((e) => ({
      id: e.id,
      ad: e.ad,
      ilce: e.ilce,
      nobet: e.nobet,
      mesafe_km: e.mesafe_km,
      adet: e.stok[barkod] ?? 0,
    }))
    .sort((a, b) => a.mesafe_km - b.mesafe_km)
  return zarf(`<StokSorgulaResponse xmlns="http://eilac.local/ilacradar"><eczaneler>${kacis(JSON.stringify(liste))}</eczaneler></StokSorgulaResponse>`)
}

function ayirt(xml) {
  const barkod = alan(xml, 'barkod')
  const eczaneId = Number(alan(xml, 'eczaneId'))
  const eczane = eczaneler.find((e) => e.id === eczaneId)
  if (!eczane || (eczane.stok[barkod] ?? 0) < 1) {
    return zarf(`<AyirtResponse xmlns="http://eilac.local/ilacradar"><kod></kod><sureDakika>0</sureDakika><mesaj>${kacis('Stok yok, ayırtma açılmadı.')}</mesaj></AyirtResponse>`)
  }
  eczane.stok[barkod] -= 1
  const kod = `RZ-${1000 + rezervasyonlar.length + 1}`
  rezervasyonlar.push({ kod, barkod, eczaneId, bitis: Date.now() + 60 * 60 * 1000 })
  return zarf(`<AyirtResponse xmlns="http://eilac.local/ilacradar"><kod>${kod}</kod><sureDakika>60</sureDakika><mesaj>${kacis(eczane.ad + ' bir saat ayırtdı.')}</mesaj></AyirtResponse>`)
}

const port = Number(process.env.RADAR_PORT || 4003)
const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/wsdl') {
    res.writeHead(200, { 'Content-Type': 'text/xml; charset=utf-8' })
    res.end(wsdl)
    return
  }
  if (req.method === 'GET' && req.url === '/saglik') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ durum: 'hazir', sahip: 'Burak' }))
    return
  }
  if (req.method === 'POST' && req.url === '/soap') {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      const xml = Buffer.concat(chunks).toString('utf8')
      const cevap = /Ayirt/i.test(xml) && !/StokSorgula/i.test(xml) ? ayirt(xml) : stokSorgula(xml)
      res.writeHead(200, { 'Content-Type': 'text/xml; charset=utf-8' })
      res.end(cevap)
    })
    return
  }
  res.writeHead(404)
  res.end('yok')
})

server.listen(port, () => {
  console.log(`İlaçRadar SOAP ${port}`)
})
