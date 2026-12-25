// Eczane stok servisi: tek bir eczanenin stokunu SOAP ile sunar (kontrat: wsdl/eczane-stok.wsdl).
// Servis yalniz kendi eczanesinin stokunu okur (stok dosyasindaki kendi kaydi); baska eczaneye ve
// merkezi veritabanina baglanmaz. Durumsuzdur: her istekte stok dosyadan okunur.
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { hataGovdesi } from '../rest/yonlendirici.js'
import { alan, el, islemAdi, kacis, zarf } from '../soap/xml.js'
import { govdeOku, jsonLogOlustur, korelasyonIdAl } from '../ortak/http.js'

export const AD_ALANI = 'http://eilac.local/eczanestok'
export const VARSAYILAN_STOK_DOSYASI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'data', 'stoklar.json')

const wsdl = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'wsdl', 'eczane-stok.wsdl'), 'utf8')
const BARKOD_DESENI = /^\d{8,14}$/ // dbo.Ilac CK_Ilac_Barkod
const ECZANE_KODU_DESENI = /^ECZ-\d{2}-\d{3}$/
const GOVDE_SINIRI = 16 * 1024

class EczaneHatasi extends Error {
  constructor(kod, mesaj, faultKodu = 'soap:Client') {
    super(mesaj)
    this.kod = kod
    this.faultKodu = faultKodu
  }
}

function fault(hata) {
  return zarf(
    `<soap:Fault><faultcode>${hata.faultKodu}</faultcode><faultstring>${kacis(hata.message)}</faultstring>` +
      `<detail><EczaneStokHata xmlns="${AD_ALANI}">${el('kod', hata.kod)}${el('mesaj', hata.message)}</EczaneStokHata></detail></soap:Fault>`,
  )
}

// Stok dosyasindan yalniz bu eczanenin kaydini dondurur: { [barkod]: adet } (dosya/kayit yoksa hata).
export function eczaneStoguOku(stokDosyasi, eczaneKodu) {
  const { _aciklama, ...tum } = JSON.parse(fs.readFileSync(stokDosyasi, 'utf8'))
  const kayit = tum[eczaneKodu]
  if (!kayit || typeof kayit !== 'object') throw new Error(`${eczaneKodu} icin stok kaydi yok: ${path.basename(stokDosyasi)}`)
  return kayit
}

export function eczaneSunucuOlustur({ eczaneKodu, stokDosyasi = VARSAYILAN_STOK_DOSYASI, log = jsonLogOlustur('eczane-stok') }) {
  if (typeof eczaneKodu !== 'string' || !ECZANE_KODU_DESENI.test(eczaneKodu)) {
    throw new Error('ECZANE_KODU ECZ-xx-xxx bicimde olmalidir.')
  }
  eczaneStoguOku(stokDosyasi, eczaneKodu) // kayit yoksa servis hic baslamaz

  function stokSorgula(xml) {
    const barkod = alan(xml, 'barkod')
    if (typeof barkod !== 'string' || !BARKOD_DESENI.test(barkod)) {
      throw new EczaneHatasi('GECERSIZ_BARKOD', 'Barkod 8-14 haneli rakamlardan olusmalidir.')
    }
    const adet = Number(eczaneStoguOku(stokDosyasi, eczaneKodu)[barkod] ?? 0)
    if (!Number.isInteger(adet) || adet < 0) throw new Error('Stok kaydi gecersiz.')
    return `<StokSorgulaResponse xmlns="${AD_ALANI}">${el('eczaneKodu', eczaneKodu)}${el('barkod', barkod)}${el('adet', adet)}</StokSorgulaResponse>`
  }

  function stokDus(xml) {
    const barkod = alan(xml, 'barkod')
    const adet = Number(alan(xml, 'adet'))
    if (typeof barkod !== 'string' || !BARKOD_DESENI.test(barkod)) {
      throw new EczaneHatasi('GECERSIZ_BARKOD', 'Barkod 8-14 haneli rakamlardan olusmalidir.')
    }
    if (!Number.isInteger(adet) || adet < 1) throw new EczaneHatasi('GECERSIZ_ISTEK', 'adet 1 veya daha buyuk bir tam sayi olmalidir.')
    const tum = JSON.parse(fs.readFileSync(stokDosyasi, 'utf8'))
    const kayit = tum[eczaneKodu]
    if (!kayit || typeof kayit !== 'object') throw new Error(`${eczaneKodu} icin stok kaydi yok.`)
    const mevcut = Number(kayit[barkod] ?? 0)
    if (mevcut < adet) throw new EczaneHatasi('STOK_YOK', 'Eczane stogu teslim icin yetersiz.')
    kayit[barkod] = mevcut - adet
    fs.writeFileSync(stokDosyasi, `${JSON.stringify(tum, null, 2)}\n`)
    return `<StokDusResponse xmlns="${AD_ALANI}">${el('eczaneKodu', eczaneKodu)}${el('barkod', barkod)}${el('adet', kayit[barkod])}</StokDusResponse>`
  }

  function stokGuncelle(xml) {
    const barkod = alan(xml, 'barkod')
    const adet = Number(alan(xml, 'adet'))
    if (typeof barkod !== 'string' || !BARKOD_DESENI.test(barkod)) {
      throw new EczaneHatasi('GECERSIZ_BARKOD', 'Barkod 8-14 haneli rakamlardan olusmalidir.')
    }
    if (!Number.isInteger(adet) || adet < 0) throw new EczaneHatasi('GECERSIZ_ISTEK', 'adet 0 veya daha buyuk bir tam sayi olmalidir.')
    const tum = JSON.parse(fs.readFileSync(stokDosyasi, 'utf8'))
    const kayit = tum[eczaneKodu]
    if (!kayit || typeof kayit !== 'object') throw new Error(`${eczaneKodu} icin stok kaydi yok.`)
    kayit[barkod] = adet
    fs.writeFileSync(stokDosyasi, `${JSON.stringify(tum, null, 2)}\n`)
    return `<StokGuncelleResponse xmlns="${AD_ALANI}">${el('eczaneKodu', eczaneKodu)}${el('barkod', barkod)}${el('adet', kayit[barkod])}</StokGuncelleResponse>`
  }

  function soapIsle(govde, hataLogu) {
    try {
      const ad = islemAdi(govde)
      if (ad === 'StokSorgula') return { durum: 200, xml: zarf(stokSorgula(govde)) }
      if (ad === 'StokDus') return { durum: 200, xml: zarf(stokDus(govde)) }
      if (ad === 'StokGuncelle') return { durum: 200, xml: zarf(stokGuncelle(govde)) }
      throw new EczaneHatasi('GECERSIZ_ISTEK', `Bilinmeyen veya eksik SOAP islemi: ${ad ?? '(yok)'}.`)
    } catch (e) {
      if (e instanceof EczaneHatasi) return { durum: 500, xml: fault(e) }
      hataLogu('error', e)
      return { durum: 500, xml: fault(new EczaneHatasi('SUNUCU_HATASI', 'Beklenmeyen bir hata olustu.', 'soap:Server')) }
    }
  }

  return http.createServer(async (req, res) => {
    const baslangic = Date.now()
    const korelasyonId = korelasyonIdAl(req.headers)
    const yol = new URL(req.url, 'http://localhost').pathname
    const yanitla = (durum, tur, icerik) => {
      res.writeHead(durum, { 'Content-Type': tur, 'X-Correlation-Id': korelasyonId })
      res.end(icerik)
      log('info', { korelasyonId, eczaneKodu, metot: req.method, yol, durum, sureMs: Date.now() - baslangic })
    }
    const jsonYanit = (durum, govde) => yanitla(durum, 'application/json; charset=utf-8', JSON.stringify(govde))
    const hataLogu = (seviye, e) => log(seviye, { korelasyonId, eczaneKodu, yol, hata: e?.message })

    try {
      if (req.method === 'GET' && yol === '/wsdl') return yanitla(200, 'text/xml; charset=utf-8', wsdl)
      if (req.method === 'GET' && yol === '/saglik') {
        try {
          eczaneStoguOku(stokDosyasi, eczaneKodu)
          return jsonYanit(200, { durum: 'hazir', sahip: 'Burak', eczaneKodu })
        } catch (e) {
          hataLogu('error', e)
          return jsonYanit(503, { durum: 'hazir degil', sahip: 'Burak', eczaneKodu })
        }
      }
      if (yol === '/soap' || yol === '/wsdl' || yol === '/saglik') {
        const izinli = yol === '/soap' ? 'POST' : 'GET'
        if (req.method !== izinli) {
          res.setHeader('Allow', izinli)
          return jsonYanit(405, hataGovdesi(405, yol, 'GECERSIZ_ISTEK', `Bu uc yalniz ${izinli} kabul eder.`, korelasyonId))
        }
        const govde = await govdeOku(req, GOVDE_SINIRI)
        if (govde === null) return jsonYanit(413, hataGovdesi(413, yol, 'GECERSIZ_ISTEK', 'Istek govdesi 16 KB sinirini asiyor.', korelasyonId))
        const { durum, xml } = soapIsle(govde, hataLogu)
        return yanitla(durum, 'text/xml; charset=utf-8', xml)
      }
      return jsonYanit(404, hataGovdesi(404, yol, 'GECERSIZ_ISTEK', 'Boyle bir uc yok.', korelasyonId))
    } catch (e) {
      hataLogu('error', e)
      if (!res.headersSent) jsonYanit(500, hataGovdesi(500, yol, 'SUNUCU_HATASI', 'Beklenmeyen bir hata olustu.', korelasyonId))
    }
  })
}
