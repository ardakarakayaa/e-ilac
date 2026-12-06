import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { CALPOL, GLIFOR, GLUKOFEN, PAROL, sunucuBaslat } from './yardimci.js'
import { sifirla } from '../src/veri/depo.js'

describe('REST', () => {
  let s
  before(async () => { s = await sunucuBaslat() })
  after(() => s.kapat())
  beforeEach(() => sifirla())

  const getir = async (yol, ayar) => {
    const yanit = await fetch(`${s.taban}${yol}`, ayar)
    return { durum: yanit.status, baslik: yanit.headers, govde: await yanit.json() }
  }
  const ayirtGonder = (govde) => getir('/ayirt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(govde) })

  it('GET /saglik hazir doner ve X-Correlation-Id yansitilir', async () => {
    const { durum, govde, baslik } = await getir('/saglik', { headers: { 'X-Correlation-Id': 'test-123' } })
    assert.equal(durum, 200)
    assert.equal(govde.durum, 'hazir')
    assert.equal(baslik.get('x-correlation-id'), 'test-123')
  })

  it('GET /stok eczaneleri nesne listesi olarak doner', async () => {
    const { durum, govde } = await getir(`/stok?barkod=${GLUKOFEN}&il=Istanbul`)
    assert.equal(durum, 200)
    assert.equal(govde.ilac.etkenMadde, 'Metformin')
    assert.deepEqual(govde.eczaneler.map((e) => [e.eczaneKodu, e.adet, e.nobetciMi]), [['ECZ-34-001', 6, true]])
  })

  it('GET /stok gecersiz barkod icin 400 ve ortak hata govdesi doner', async () => {
    const { durum, govde } = await getir('/stok?barkod=12ab&il=Ankara', { headers: { 'X-Correlation-Id': 'abc' } })
    assert.equal(durum, 400)
    assert.equal(govde.kod, 'GECERSIZ_BARKOD')
    assert.equal(govde.status, 400)
    assert.equal(govde.requestId, 'abc')
  })

  it('GET /stok bilinmeyen ilac icin 404 doner', async () => {
    assert.equal((await getir('/stok?barkod=11111111&il=Ankara')).durum, 404)
  })

  it('POST /ayirt 201 ile BEKLIYOR ayirtma doner', async () => {
    const { durum, govde } = await ayirtGonder({ barkod: GLIFOR, eczaneKodu: 'ECZ-35-001' })
    assert.equal(durum, 201)
    assert.equal(govde.durum, 'BEKLIYOR')
    assert.equal(govde.adet, 1)
    assert.equal(Date.parse(govde.bitisZamani) - Date.parse(govde.baslangicZamani), 60 * 60 * 1000)
  })

  it('POST /ayirt hata durumlari: stok yok 409, eczane yok 404, bozuk JSON 400', async () => {
    assert.equal((await ayirtGonder({ barkod: GLIFOR, eczaneKodu: 'ECZ-34-001' })).durum, 409)
    assert.equal((await ayirtGonder({ barkod: GLIFOR, eczaneKodu: 'ECZ-99-999' })).durum, 404)
    const bozuk = await getir('/ayirt', { method: 'POST', body: '{bozuk' })
    assert.equal(bozuk.durum, 400)
    assert.equal(bozuk.govde.kod, 'GECERSIZ_ISTEK')
  })

  it('GET /muadil muadilleri ve stoklu eczaneleri doner', async () => {
    const { durum, govde } = await getir(`/muadil?barkod=${PAROL}&il=Ankara`)
    assert.equal(durum, 200)
    assert.equal(govde.muadiller[0].barkod, CALPOL)
    assert.equal(govde.muadiller[0].eczaneler[0].eczaneKodu, 'ECZ-06-001')
  })

  it('bilinmeyen uc 404, yanlis metot 405 doner', async () => {
    assert.equal((await getir('/yok')).durum, 404)
    const yanlis = await getir('/ayirt')
    assert.equal(yanlis.durum, 405)
    assert.equal(yanlis.baslik.get('allow'), 'POST')
  })

  it('SOAP ve REST ayni sonucu verir (tek is katmani)', async () => {
    const rest = (await getir(`/stok?barkod=${GLUKOFEN}&il=Izmir`)).govde.eczaneler[0]
    const { soapCagir, etiket } = await import('./yardimci.js')
    const { xml } = await soapCagir(s.taban, 'StokSorgula', { barkod: GLUKOFEN, il: 'Izmir' })
    assert.equal(etiket(xml, 'eczaneKodu'), rest.eczaneKodu)
    assert.equal(Number(etiket(xml, 'adet')), rest.adet)
  })
})
