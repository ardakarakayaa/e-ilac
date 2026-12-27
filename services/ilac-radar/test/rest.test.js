import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { CALPOL, GLIFOR, GLUKOFEN, PAROL, AYSE, sunucuBaslat } from './yardimci.js'

describe('REST', () => {
  let s
  beforeEach(async () => { s = await sunucuBaslat() })
  afterEach(() => s.kapat())

  const getir = async (yol, ayar) => {
    // Varsayilan kimlik: Ayse (gateway'in ekledigi X-Kullanici-Id). Kimlik testleri kimlik.test.js'de.
    const yanit = await fetch(`${s.taban}${yol}`, { ...ayar, headers: { 'X-Kullanici-Id': String(AYSE), ...ayar?.headers } })
    return { durum: yanit.status, baslik: yanit.headers, govde: await yanit.json() }
  }
  const ayirtGonder = (govde) => getir('/ayirt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(govde) })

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

  it('GET /stok ilce verilince yalniz o ilcenin eczanelerini doner', async () => {
    const { durum, govde } = await getir(`/stok?barkod=${PAROL}&il=Manisa&ilce=Yunusemre`)
    assert.equal(durum, 200)
    assert.deepEqual(govde.eczaneler.map((e) => e.eczaneKodu), ['ECZ-45-002'])
    const cigli = await getir(`/stok?barkod=${PAROL}&il=Izmir&ilce=Cigli`)
    assert.equal(cigli.govde.eczaneler.length, 0) // sahte katalogda Cigli yok; Karsiyaka gelmez
    const izmir = await getir(`/stok?barkod=${PAROL}&il=Izmir`)
    assert.equal(izmir.govde.eczaneler.some((e) => e.eczaneKodu === 'ECZ-35-001'), true)
  })

  it('GET /muadil ilce verilince yalniz o ilcedeki stoklu eczaneleri doner', async () => {
    const { govde } = await getir(`/muadil?barkod=${PAROL}&il=Manisa&ilce=Yunusemre`)
    const calpol = govde.muadiller.find((m) => m.barkod === CALPOL)
    assert.ok(calpol)
    assert.ok(calpol.eczaneler.length > 0)
    assert.equal(calpol.eczaneler.every((e) => e.ilce === 'Yunusemre'), true)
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

  it('GET /stok GTIN-14 bastaki 0 ile katalog barkodunu bulur', async () => {
    const { durum, govde } = await getir(`/stok?barkod=0${GLUKOFEN}&il=Istanbul`)
    assert.equal(durum, 200)
    assert.equal(govde.ilac.barkod, GLUKOFEN)
  })

  it('POST /ayirt 201 ile BEKLIYOR ayirtma doner', async () => {
    const { durum, govde } = await ayirtGonder({ barkod: GLIFOR, eczaneKodu: 'ECZ-35-001', hastaId: 1 })
    assert.equal(durum, 201)
    assert.equal(govde.durum, 'BEKLIYOR')
    assert.equal(govde.adet, 1)
    assert.equal(Date.parse(govde.bitisZamani) - Date.parse(govde.baslangicZamani), 60 * 60 * 1000)
  })

  it('POST /ayirt receteKalemId hastaya ve barkoda aitse baglar; uyumsuz kalem 409', async () => {
    const bagli = await ayirtGonder({ barkod: '8699540090019', eczaneKodu: 'ECZ-45-001', receteKalemId: 2 })
    assert.equal(bagli.durum, 201)
    assert.equal(bagli.govde.receteKalemId, 2)
    const uyumsuz = await ayirtGonder({ barkod: PAROL, eczaneKodu: 'ECZ-45-001', receteKalemId: 2 })
    assert.equal(uyumsuz.durum, 409)
    assert.equal(uyumsuz.govde.kod, 'RECETE_KALEM_UYUMSUZ')
    const bicim = await ayirtGonder({ barkod: PAROL, eczaneKodu: 'ECZ-45-001', receteKalemId: 'x' })
    assert.equal(bicim.durum, 400)
    assert.equal(bicim.govde.kod, 'GECERSIZ_ISTEK')
  })

  it('GET /stok stoklu eczanelerden birini onerilen olarak isaretler', async () => {
    const { govde } = await getir(`/stok?barkod=${PAROL}&il=Manisa&enlem=38.6191&boylam=27.4289`)
    const onerilen = govde.eczaneler.filter((e) => e.onerilenMi)
    assert.equal(onerilen.length, 1)
    assert.equal(onerilen[0].adet > 0, true)
    assert.equal(govde.eczaneler[0].onerilenMi, true)
  })

  it('GET /stok her eczane icin katalogdaki enlem ve boylami doner', async () => {
    const { govde } = await getir(`/stok?barkod=${GLUKOFEN}&il=Manisa`)
    assert.ok(govde.eczaneler.length > 0)
    for (const e of govde.eczaneler) {
      assert.equal(typeof e.enlem, 'number')
      assert.equal(typeof e.boylam, 'number')
      assert.equal(e.mesafeKm, undefined)
    }
    const sehzadeler = govde.eczaneler.find((e) => e.eczaneKodu === 'ECZ-45-001')
    assert.deepEqual([sehzadeler.enlem, sehzadeler.boylam], [38.6191, 27.4289])
  })

  it('POST /ayirt hata durumlari: stok yok 409, eczane yok 404, bozuk JSON 400', async () => {
    assert.equal((await ayirtGonder({ barkod: GLIFOR, eczaneKodu: 'ECZ-34-001', hastaId: 1 })).durum, 409)
    assert.equal((await ayirtGonder({ barkod: GLIFOR, eczaneKodu: 'ECZ-99-999', hastaId: 1 })).durum, 404)
    const bozuk = await getir('/ayirt', { method: 'POST', body: '{bozuk' })
    assert.equal(bozuk.durum, 400)
    assert.equal(bozuk.govde.kod, 'GECERSIZ_ISTEK')
  })

  it('POST /ayirt hastaId yoksa kullanicinin kendi hastasi adina acilir; gecersiz hastaId 400', async () => {
    const kendi = await ayirtGonder({ barkod: GLIFOR, eczaneKodu: 'ECZ-06-001' })
    assert.equal(kendi.durum, 201)
    const bozuk = await ayirtGonder({ barkod: GLIFOR, eczaneKodu: 'ECZ-06-001', hastaId: 'x' })
    assert.equal(bozuk.durum, 400)
    assert.equal(bozuk.govde.kod, 'GECERSIZ_ISTEK')
  })

  it('GET /ayirt/{kod} durumu doner; POST /ayirt/{kod}/iptal iptal eder', async () => {
    const { govde: acilan } = await ayirtGonder({ barkod: GLIFOR, eczaneKodu: 'ECZ-06-001', hastaId: 1 })
    const durum = await getir(`/ayirt/${acilan.ayirtmaKodu}?hastaId=1`)
    assert.equal(durum.durum, 200)
    assert.equal(durum.govde.durum, 'BEKLIYOR')
    assert.equal((await getir(`/ayirt/${acilan.ayirtmaKodu}?hastaId=2`)).durum, 403) // baska hasta, yakin degil
    assert.equal((await getir(`/ayirt/${acilan.ayirtmaKodu}`)).durum, 200) // hastaId yok: kendi hastasi

    const iptalIstegi = (hastaId) => getir(`/ayirt/${acilan.ayirtmaKodu}/iptal`, { method: 'POST', body: JSON.stringify({ hastaId }) })
    assert.equal((await iptalIstegi(2)).durum, 403)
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

  it('GET /ayirtmalar son 30 gunu en yeni ustte listeler; iptal edilen kayit IPTAL olarak kalir', async () => {
    const ilk = (await ayirtGonder({ barkod: GLIFOR, eczaneKodu: 'ECZ-06-001', hastaId: 1 })).govde
    s.depo.saatiIlerlet(5)
    const ikinci = (await ayirtGonder({ barkod: PAROL, eczaneKodu: 'ECZ-45-001', hastaId: 1 })).govde
    const liste = await getir('/ayirtmalar')
    assert.equal(liste.durum, 200)
    assert.deepEqual(liste.govde.ayirtmalar.map((a) => a.ayirtmaKodu), [ikinci.ayirtmaKodu, ilk.ayirtmaKodu])
    assert.equal(liste.govde.ayirtmalar[0].ilacAd.length > 0, true)
    assert.equal(liste.govde.ayirtmalar[0].eczaneAd.length > 0, true)
    await getir(`/ayirt/${ilk.ayirtmaKodu}/iptal`, { method: 'POST', body: JSON.stringify({}) })
    const sonra = (await getir('/ayirtmalar')).govde.ayirtmalar.find((a) => a.ayirtmaKodu === ilk.ayirtmaKodu)
    assert.equal(sonra.durum, 'IPTAL')
    s.depo.saatiIlerlet(31 * 24 * 60)
    assert.equal((await getir('/ayirtmalar')).govde.ayirtmalar.length, 0)
  })

  it('POST /haber-ver kayit acar, stok gorununce bildirim uretir', async () => {
    const kayit = await getir('/haber-ver', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ barkod: GLIFOR, il: 'Ankara' }),
    })
    assert.equal(kayit.durum, 201)
    assert.equal(kayit.govde.durum, 'AKTIF')
    await getir(`/stok?barkod=${GLIFOR}&il=Manisa`) // Manisa'da Glifor yok; kayit aktif kalir
    assert.equal((await getir('/haber-ver')).govde.kayitlar[0].durum, 'AKTIF')
    await getir(`/stok?barkod=${GLIFOR}&il=Ankara`)
    const liste = await getir('/haber-ver')
    assert.equal(liste.govde.kayitlar[0].durum, 'BILDIRILDI')
    assert.equal(s.depo.bildirimler().some((b) => b.tur === 'STOK'), true)
  })

  it('SOAP ve REST ayni sonucu verir (tek is katmani)', async () => {
    const rest = (await getir(`/stok?barkod=${GLUKOFEN}&il=Izmir`)).govde.eczaneler[0]
    const { soapCagir, etiket } = await import('./yardimci.js')
    const { xml } = await soapCagir(s.taban, 'StokSorgula', { barkod: GLUKOFEN, il: 'Izmir' })
    assert.equal(etiket(xml, 'eczaneKodu'), rest.eczaneKodu)
    assert.equal(Number(etiket(xml, 'adet')), rest.adet)
  })
})
