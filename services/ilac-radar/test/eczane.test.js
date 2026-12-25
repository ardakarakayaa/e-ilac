import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { eczaneSunucuOlustur } from '../src/eczane/eczaneSunucu.js'
import { GLIFOR, GLUKOFEN } from './yardimci.js'

const AD_ALANI = 'http://eilac.local/eczanestok'
const zarf = (govde) => `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>${govde}</soap:Body></soap:Envelope>`
const stokIstegi = (barkod) => zarf(`<StokSorgula xmlns="${AD_ALANI}"><barkod>${barkod}</barkod></StokSorgula>`)
const dusIstegi = (barkod, adet) => zarf(`<StokDus xmlns="${AD_ALANI}"><barkod>${barkod}</barkod><adet>${adet}</adet></StokDus>`)
const guncelleIstegi = (barkod, adet) => zarf(`<StokGuncelle xmlns="${AD_ALANI}"><barkod>${barkod}</barkod><adet>${adet}</adet></StokGuncelle>`)
const etiket = (xml, ad) => xml.match(new RegExp(`<${ad}>([^<]*)</${ad}>`))?.[1]

async function baslat(eczaneKodu, stokDosyasi) {
  const sunucu = eczaneSunucuOlustur({ eczaneKodu, stokDosyasi, log: () => {} })
  await new Promise((coz) => sunucu.listen(0, '127.0.0.1', coz))
  return { taban: `http://127.0.0.1:${sunucu.address().port}`, kapat: () => new Promise((coz) => sunucu.close(coz)) }
}

const soap = (taban, govde, basliklar = {}) =>
  fetch(`${taban}/soap`, { method: 'POST', headers: { 'Content-Type': 'text/xml', ...basliklar }, body: govde })

describe('Eczane stok servisi', () => {
  let e
  beforeEach(async () => { e = await baslat('ECZ-34-001') })
  afterEach(() => e.kapat())

  it('StokSorgula yalniz kendi eczanesinin stogunu doner', async () => {
    const yanit = await soap(e.taban, stokIstegi(GLUKOFEN))
    const xml = await yanit.text()
    assert.equal(yanit.status, 200)
    assert.equal(etiket(xml, 'eczaneKodu'), 'ECZ-34-001')
    assert.equal(etiket(xml, 'barkod'), GLUKOFEN)
    assert.equal(etiket(xml, 'adet'), '6') // data/stoklar.json: Moda Eczanesi
    assert.match(xml, new RegExp(`<StokSorgulaResponse xmlns="${AD_ALANI}">`))
  })

  it('stokta olmayan veya hic tanimsiz barkod icin 0 doner', async () => {
    assert.equal(etiket(await (await soap(e.taban, stokIstegi(GLIFOR))).text(), 'adet'), '0')
    assert.equal(etiket(await (await soap(e.taban, stokIstegi('12345678'))).text(), 'adet'), '0')
  })

  it('gecersiz barkod soap:Fault GECERSIZ_BARKOD doner', async () => {
    for (const barkod of ['abc', '123', '1234567890123456', "1' OR '1'='1"]) {
      const yanit = await soap(e.taban, stokIstegi(barkod.replace(/'/g, '&apos;')))
      const xml = await yanit.text()
      assert.equal(yanit.status, 500, barkod)
      assert.match(xml, /<soap:Fault>/)
      assert.equal(etiket(xml, 'kod'), 'GECERSIZ_BARKOD')
      assert.equal(etiket(xml, 'faultcode'), 'soap:Client')
    }
  })

  it('bilinmeyen SOAP islemi GECERSIZ_ISTEK faultu doner', async () => {
    const xml = await (await soap(e.taban, zarf(`<Ayirt xmlns="${AD_ALANI}"/>`))).text()
    assert.equal(etiket(xml, 'kod'), 'GECERSIZ_ISTEK')
  })

  it('/wsdl kontrati, /saglik durumu doner; bilinmeyen uc 404, yanlis metot 405', async () => {
    const wsdl = await fetch(`${e.taban}/wsdl`)
    assert.equal(wsdl.status, 200)
    const wsdlMetni = await wsdl.text()
    assert.match(wsdlMetni, /name="EczaneStok"/)
    assert.match(wsdlMetni, /<operation name="StokGuncelle">/)
    const saglik = await fetch(`${e.taban}/saglik`)
    assert.equal(saglik.status, 200)
    assert.deepEqual(await saglik.json(), { durum: 'hazir', sahip: 'Burak', eczaneKodu: 'ECZ-34-001' })
    assert.equal((await fetch(`${e.taban}/yok`)).status, 404)
    const yanlis = await fetch(`${e.taban}/soap`)
    assert.equal(yanlis.status, 405)
    assert.equal(yanlis.headers.get('allow'), 'POST')
  })

  it('X-Correlation-Id yanita aktarilir; gecersizse yenisi uretilir', async () => {
    const yanit = await soap(e.taban, stokIstegi(GLUKOFEN), { 'X-Correlation-Id': 'korelasyon-1' })
    assert.equal(yanit.headers.get('x-correlation-id'), 'korelasyon-1')
    const gecersiz = await soap(e.taban, stokIstegi(GLUKOFEN), { 'X-Correlation-Id': 'a b<c>' })
    assert.notEqual(gecersiz.headers.get('x-correlation-id'), 'a b<c>')
  })

  it('cok buyuk govde 413 doner', async () => {
    const yanit = await soap(e.taban, 'x'.repeat(17 * 1024))
    assert.equal(yanit.status, 413)
  })
})

describe('Eczane stok servisi: baslatma', () => {
  it('gecersiz eczane kodu veya stok kaydi olmayan eczane ile baslamaz', () => {
    assert.throws(() => eczaneSunucuOlustur({ eczaneKodu: 'xyz' }), /ECZ-xx-xxx/)
    assert.throws(() => eczaneSunucuOlustur({ eczaneKodu: 'ECZ-99-999' }), /stok kaydi yok/)
  })

  it('stok dosyasindan yalniz kendi kaydini okur ve her istekte yeniden okur', async () => {
    const dosya = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'eczane-')), 'stok.json')
    fs.writeFileSync(dosya, JSON.stringify({ 'ECZ-06-001': { [GLUKOFEN]: 4 }, 'ECZ-34-001': { [GLUKOFEN]: 99 } }))
    const e = await baslat('ECZ-06-001', dosya)
    try {
      assert.equal(etiket(await (await soap(e.taban, stokIstegi(GLUKOFEN))).text(), 'adet'), '4')
      fs.writeFileSync(dosya, JSON.stringify({ 'ECZ-06-001': { [GLUKOFEN]: 7 } }))
      assert.equal(etiket(await (await soap(e.taban, stokIstegi(GLUKOFEN))).text(), 'adet'), '7')
    } finally {
      await e.kapat()
      fs.rmSync(path.dirname(dosya), { recursive: true, force: true })
    }
  })

  it('StokDus stogu azaltir; yetersiz stokta STOK_YOK doner', async () => {
    const dosya = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'eczane-')), 'stok.json')
    fs.writeFileSync(dosya, JSON.stringify({ 'ECZ-06-001': { [GLUKOFEN]: 4 } }))
    const e = await baslat('ECZ-06-001', dosya)
    try {
      const dus = await soap(e.taban, dusIstegi(GLUKOFEN, 1))
      const xml = await dus.text()
      assert.equal(dus.status, 200)
      assert.equal(etiket(xml, 'adet'), '3')
      assert.equal(etiket(await (await soap(e.taban, stokIstegi(GLUKOFEN))).text(), 'adet'), '3')
      const yok = await soap(e.taban, dusIstegi(GLUKOFEN, 10))
      assert.equal(yok.status, 500)
      assert.equal(etiket(await yok.text(), 'kod'), 'STOK_YOK')
    } finally {
      await e.kapat()
      fs.rmSync(path.dirname(dosya), { recursive: true, force: true })
    }
  })

  it('StokGuncelle fiziksel adedi yazar; gecersiz adet GECERSIZ_ISTEK doner', async () => {
    const dosya = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'eczane-')), 'stok.json')
    fs.writeFileSync(dosya, JSON.stringify({ 'ECZ-06-001': { [GLUKOFEN]: 4 } }))
    const e = await baslat('ECZ-06-001', dosya)
    try {
      const guncelle = await soap(e.taban, guncelleIstegi(GLUKOFEN, 9))
      const xml = await guncelle.text()
      assert.equal(guncelle.status, 200)
      assert.equal(etiket(xml, 'adet'), '9')
      assert.equal(etiket(await (await soap(e.taban, stokIstegi(GLUKOFEN))).text(), 'adet'), '9')
      const sifir = await soap(e.taban, guncelleIstegi(GLUKOFEN, 0))
      assert.equal(sifir.status, 200)
      assert.equal(etiket(await sifir.text(), 'adet'), '0')
      const kotu = await soap(e.taban, guncelleIstegi(GLUKOFEN, -1))
      assert.equal(kotu.status, 500)
      assert.equal(etiket(await kotu.text(), 'kod'), 'GECERSIZ_ISTEK')
    } finally {
      await e.kapat()
      fs.rmSync(path.dirname(dosya), { recursive: true, force: true })
    }
  })
})
