import fs from 'node:path'
import { projeKok } from './db.js'

const registry = JSON.parse(fs.readFileSync(path.join(projeKok, 'registry', 'hizmetler.json'), 'utf8'))
const radar = registry.hizmetler.find((h) => h.ad === 'IlacRadarStok')

function alan(xml, ad) {
  const re = new RegExp(`<(?:\\w+:)?${ad}>([^<]*)</(?:\\w+:)?${ad}>`, 'i')
  const m = xml.match(re)
  return m ? m[1].trim() : ''
}

async function cagir(govde) {
  const res = await fetch(radar.adres, {
    method: 'POST',
    headers: { 'Content-Type': 'text/xml; charset=utf-8' },
    body: `<?xml version="1.0" encoding="UTF-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:rad="http://eilac.local/ilacradar">
  <soap:Body>${govde}</soap:Body>
</soap:Envelope>`,
  })
  return res.text()
}

export async function stokSorgula(barkod, il) {
  const xml = await cagir(`<rad:StokSorgula><rad:barkod>${barkod}</rad:barkod><rad:il>${il}</rad:il></rad:StokSorgula>`)
  const ham = alan(xml, 'eczaneler')
  return ham ? JSON.parse(ham) : []
}

export async function ayirt(barkod, eczaneId) {
  const xml = await cagir(`<rad:Ayirt><rad:barkod>${barkod}</rad:barkod><rad:eczaneId>${eczaneId}</rad:eczaneId></rad:Ayirt>`)
  return {
    kod: alan(xml, 'kod'),
    sureDakika: Number(alan(xml, 'sureDakika') || 0),
    mesaj: alan(xml, 'mesaj'),
  }
}
