import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { CALPOL, GLIFOR, GLUKOFEN, PAROL, sunucuBaslat, soapCagir, etiket } from './yardimci.js'
import { sifirla } from '../src/veri/depo.js'

describe('SOAP', () => {
  let s
  before(async () => { s = await sunucuBaslat() })
  after(() => s.kapat())
  beforeEach(() => sifirla())

  it('/wsdl uc islemi ve Eczane complexType tipini yayinlar', async () => {
    const yanit = await fetch(`${s.taban}/wsdl`)
    const wsdl = await yanit.text()
    assert.equal(yanit.status, 200)
    for (const ad of ['StokSorgula', 'Ayirt', 'MuadilOner']) assert.match(wsdl, new RegExp(`<operation name="${ad}">`))
    assert.match(wsdl, /<xsd:complexType name="Eczane">/)
  })

  it('StokSorgula eczaneleri JSON string degil complexType olarak doner', async () => {
    const { durum, xml } = await soapCagir(s.taban, 'StokSorgula', { barkod: GLUKOFEN, il: 'istanbul' })
    assert.equal(durum, 200)
    assert.match(xml, /<eczaneler><eczane>/)
    assert.equal(etiket(xml, 'eczaneKodu'), 'ECZ-34-001')
    assert.equal(etiket(xml, 'nobetciMi'), 'true')
    assert.equal(etiket(xml, 'guvenSkoru'), '4.8')
    assert.equal(etiket(xml, 'adet'), '6')
    assert.doesNotMatch(xml, /&quot;|\{"/) // icinde JSON yok
    assert.equal(etiket(xml, 'mesafeKm'), undefined) // konum verilmedi
  })

  it('StokSorgula enlem/boylam verilirse mesafeKm hesaplar; guven skoru bilinmeyen eczanede eleman yoktur', async () => {
    const { xml } = await soapCagir(s.taban, 'StokSorgula', { barkod: GLUKOFEN, il: 'Izmir', enlem: 38.46, boylam: 27.12 })
    assert.ok(Number(etiket(xml, 'mesafeKm')) < 5)
    assert.equal(etiket(xml, 'guvenSkoru'), undefined)
  })

  it('Ayirt BEKLIYOR durumunda en fazla 60 dk sureli ayirtma acar ve stoktan dusurur', async () => {
    const { durum, xml } = await soapCagir(s.taban, 'Ayirt', { barkod: GLIFOR, eczaneKodu: 'ECZ-06-001', adet: 2 })
    assert.equal(durum, 200)
    assert.match(etiket(xml, 'ayirtmaKodu'), /^AYR-/)
    assert.equal(etiket(xml, 'durum'), 'BEKLIYOR')
    const fark = Date.parse(etiket(xml, 'bitisZamani')) - Date.parse(etiket(xml, 'baslangicZamani'))
    assert.equal(fark, 60 * 60 * 1000)
    assert.equal(etiket(xml, 'sureDakika'), '60')

    const sorgu = await soapCagir(s.taban, 'StokSorgula', { barkod: GLIFOR, il: 'Ankara' })
    assert.equal(etiket(sorgu.xml, 'adet'), '2') // 4 - 2
  })

  it('Ayirt stok yetmezse soap:Fault doner (STOK_YOK)', async () => {
    const { durum, xml } = await soapCagir(s.taban, 'Ayirt', { barkod: GLIFOR, eczaneKodu: 'ECZ-34-001' })
    assert.equal(durum, 500)
    assert.match(xml, /<faultcode>soap:Client<\/faultcode>/)
    assert.equal(etiket(xml, 'kod'), 'STOK_YOK')
  })

  it('Ayirt bilinmeyen eczane ve gecersiz adet icin Fault doner', async () => {
    const yok = await soapCagir(s.taban, 'Ayirt', { barkod: GLIFOR, eczaneKodu: 'ECZ-99-999' })
    assert.equal(etiket(yok.xml, 'kod'), 'ECZANE_BULUNAMADI')
    const adet = await soapCagir(s.taban, 'Ayirt', { barkod: GLIFOR, eczaneKodu: 'ECZ-06-001', adet: 0 })
    assert.equal(etiket(adet.xml, 'kod'), 'GECERSIZ_ISTEK')
  })

  it('MuadilOner ayni etken maddeli ilaclari ve stoklu eczaneleri doner', async () => {
    const { durum, xml } = await soapCagir(s.taban, 'MuadilOner', { barkod: PAROL, il: 'Ankara' })
    assert.equal(durum, 200)
    assert.match(xml, /<muadil><barkod>/)
    assert.ok(xml.includes(`<barkod>${CALPOL}</barkod>`))
    assert.equal(etiket(xml, 'etkenMadde'), 'Parasetamol')
    assert.match(xml, /<muadiller><muadil>.*<eczane><eczaneKodu>ECZ-06-001<\/eczaneKodu>/s)
  })

  it('MuadilOner stoklu eczane yoksa bos eczane listesi doner', async () => {
    const { xml } = await soapCagir(s.taban, 'MuadilOner', { barkod: GLIFOR, il: 'Ankara' }) // Glukofen Ankara'da 0
    assert.ok(xml.includes(`<barkod>${GLUKOFEN}</barkod>`))
    assert.match(xml, /<eczaneler><\/eczaneler>/)
  })

  it('gecersiz barkod, bilinmeyen ilac ve bilinmeyen islem Fault doner', async () => {
    assert.equal(etiket((await soapCagir(s.taban, 'StokSorgula', { barkod: 'abc', il: 'Ankara' })).xml, 'kod'), 'GECERSIZ_BARKOD')
    assert.equal(etiket((await soapCagir(s.taban, 'StokSorgula', { barkod: '11111111', il: 'Ankara' })).xml, 'kod'), 'ILAC_BULUNAMADI')
    const bilinmeyen = await soapCagir(s.taban, 'Yok', {})
    assert.equal(bilinmeyen.durum, 500)
    assert.equal(etiket(bilinmeyen.xml, 'kod'), 'GECERSIZ_ISTEK')
  })

  it('yalniz enlem verilirse GECERSIZ_ISTEK doner', async () => {
    const { xml } = await soapCagir(s.taban, 'StokSorgula', { barkod: GLIFOR, il: 'Ankara', enlem: 39.9 })
    assert.equal(etiket(xml, 'kod'), 'GECERSIZ_ISTEK')
  })
})
