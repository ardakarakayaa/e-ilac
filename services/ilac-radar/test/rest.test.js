import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { CALPOL, GLIFOR, GLUKOFEN, PAROL, kimlikBasligi, sunucuBaslat } from './yardimci.js'

describe('REST', () => {
  let s
  beforeEach(async () => { s = await sunucuBaslat() })
  afterEach(() => s.kapat())

  const getir = async (yol, ayar = {}, kullaniciId) => {
    const yanit = await fetch(`${s.taban}${yol}`, { ...ayar, headers: { ...kimlikBasligi(kullaniciId), ...ayar.headers } })
    return { durum: yanit.status, baslik: yanit.headers, govde: await yanit.json() }
  }
  const ayirtGonder = (govde, kullaniciId) => getir('/ayirt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(govde) }, kullaniciId)

  it('GET /saglik hazir doner ve X-Correlation-Id yansitilir', async () => {
    const { durum, govde, baslik } = await getir('/saglik', { headers: { 'X-Correlation-Id': 'test-123' } })
    assert.equal(durum, 200)
    assert.equal(govde.durum, 'hazir')
    assert.equal(govde.veritabani, 'bagli')
    assert.equal(baslik.get('x-correlation-id'), 'test-123')
  })

  it('GET /saglik veritabani yoksa 503 doner', async () => {
    s.depo.saglikliYap(false)
    const { durum, govde } = await getir('/saglik')
    assert.equal(durum, 503)
    assert.equal(govde.veritabani, 'yok')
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
    const { durum, govde } = await ayirtGonder({ barkod: GLIFOR, eczaneKodu: 'ECZ-35-001', hastaId: 2 })
    assert.equal(durum, 201)
    assert.equal(govde.durum, 'BEKLIYOR')
    assert.equal(govde.adet, 1)
    assert.equal(Date.parse(govde.bitisZamani) - Date.parse(govde.baslangicZamani), 60 * 60 * 1000)
  })

  it('POST /ayirt hata durumlari: stok yok 409, eczane yok 404, bozuk JSON 400', async () => {
    assert.equal((await ayirtGonder({ barkod: GLIFOR, eczaneKodu: 'ECZ-34-001', hastaId: 1 })).durum, 409)
    assert.equal((await ayirtGonder({ barkod: GLIFOR, eczaneKodu: 'ECZ-99-999', hastaId: 1 })).durum, 404)
    const bozuk = await getir('/ayirt', { method: 'POST', body: '{bozuk' })
    assert.equal(bozuk.durum, 400)
    assert.equal(bozuk.govde.kod, 'GECERSIZ_ISTEK')
  })

  it('POST /ayirt hastaId yoksa 400, bilinmeyen hasta 404 doner', async () => {
    const eksik = await ayirtGonder({ barkod: GLIFOR, eczaneKodu: 'ECZ-06-001' })
    assert.equal(eksik.durum, 400)
    assert.equal(eksik.govde.kod, 'GECERSIZ_ISTEK')
    const hasta = await ayirtGonder({ barkod: GLIFOR, eczaneKodu: 'ECZ-06-001', hastaId: 99 })
    assert.equal(hasta.durum, 404)
    assert.equal(hasta.govde.kod, 'HASTA_BULUNAMADI')
  })

  it('GET /ayirt/{kod} durumu doner; POST /ayirt/{kod}/iptal iptal eder', async () => {
    const { govde: acilan } = await ayirtGonder({ barkod: GLIFOR, eczaneKodu: 'ECZ-06-001', hastaId: 1 })
    const durum = await getir(`/ayirt/${acilan.ayirtmaKodu}?hastaId=1`)
    assert.equal(durum.durum, 200)
    assert.equal(durum.govde.durum, 'BEKLIYOR')
    assert.equal((await getir(`/ayirt/${acilan.ayirtmaKodu}?hastaId=2`)).durum, 404)
    assert.equal((await getir(`/ayirt/${acilan.ayirtmaKodu}`)).durum, 400) // hastaId yok

    const iptalIstegi = (hastaId) => getir(`/ayirt/${acilan.ayirtmaKodu}/iptal`, { method: 'POST', body: JSON.stringify({ hastaId }) })
    assert.equal((await iptalIstegi(2)).durum, 404)
    const iptal = await iptalIstegi(1)
    assert.equal(iptal.durum, 200)
    assert.equal(iptal.govde.durum, 'IPTAL')
    assert.equal((await iptalIstegi(1)).durum, 409)
  })

  it('suresi dolan ayirtma durumda SURESI_DOLDU gorunur', async () => {
    const { govde: acilan } = await ayirtGonder({ barkod: GLIFOR, eczaneKodu: 'ECZ-06-001', hastaId: 1 })
    s.depo.saatiIlerlet(61)
    assert.equal((await getir(`/ayirt/${acilan.ayirtmaKodu}?hastaId=1`)).govde.durum, 'SURESI_DOLDU')
  })

  it('ayirtma uclari kimlik basligi yoksa 401 doner', async () => {
    const acilis = await ayirtGonder({ barkod: GLIFOR, eczaneKodu: 'ECZ-06-001', hastaId: 1 }, null)
    assert.equal(acilis.durum, 401)
    assert.equal(acilis.govde.kod, 'KIMLIK_YOK')
    assert.equal((await getir('/ayirt/AYR-T0001?hastaId=1', {}, null)).durum, 401)
    assert.equal((await getir('/ayirt/AYR-T0001/iptal', { method: 'POST', body: JSON.stringify({ hastaId: 1 }) }, null)).durum, 401)
  })

  it('kullanici erisimi olmayan hasta adina ayirtma acamaz, goremez ve iptal edemez (403)', async () => {
    // Ayse (kullanici 2) kendi hastasi 1 icin ayirtma acabilir.
    const { durum, govde: acilan } = await ayirtGonder({ barkod: GLIFOR, eczaneKodu: 'ECZ-06-001', hastaId: 1 }, 2)
    assert.equal(durum, 201)

    // Ayse, Elif'in hastasi (hastaId 2) adina islem yapamaz.
    const baskasi = await ayirtGonder({ barkod: GLIFOR, eczaneKodu: 'ECZ-06-001', hastaId: 2 }, 2)
    assert.equal(baskasi.durum, 403)
    assert.equal(baskasi.govde.kod, 'YETKI_YOK')
    assert.equal((await getir(`/ayirt/${acilan.ayirtmaKodu}?hastaId=1`, {}, 5)).durum, 403)
    const iptal = await getir(`/ayirt/${acilan.ayirtmaKodu}/iptal`, { method: 'POST', body: JSON.stringify({ hastaId: 1 }) }, 5)
    assert.equal(iptal.durum, 403)
    assert.equal((await getir(`/ayirt/${acilan.ayirtmaKodu}?hastaId=1`, {}, 2)).govde.durum, 'BEKLIYOR')

    // Mehmet (kullanici 3), Ayse'nin yakini olarak hasta 1 icin islem yapabilir.
    assert.equal((await getir(`/ayirt/${acilan.ayirtmaKodu}?hastaId=1`, {}, 3)).durum, 200)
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
    assert.equal((await getir('/stok', { method: 'POST', body: '{}' })).baslik.get('allow'), 'GET')
  })

  it('SOAP ve REST ayni sonucu verir (tek is katmani)', async () => {
    const rest = (await getir(`/stok?barkod=${GLUKOFEN}&il=Izmir`)).govde.eczaneler[0]
    const { soapCagir, etiket } = await import('./yardimci.js')
    const { xml } = await soapCagir(s.taban, 'StokSorgula', { barkod: GLUKOFEN, il: 'Izmir' })
    assert.equal(etiket(xml, 'eczaneKodu'), rest.eczaneKodu)
    assert.equal(Number(etiket(xml, 'adet')), rest.adet)
  })
})
