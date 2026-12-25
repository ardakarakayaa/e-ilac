import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { AYSE, DOKTOR, ELIF, GLUKOFEN, MEHMET, PAROL, kimlikBasligi, soapCagir, sunucuBaslat } from './yardimci.js'

describe('GET /ayirtmalarim: hastanin ayirtmalari', () => {
  let s
  beforeEach(async () => { s = await sunucuBaslat() })
  afterEach(() => s.kapat())

  const getir = async (yol, kimlik = AYSE) => {
    const yanit = await fetch(`${s.taban}${yol}`, { headers: kimlikBasligi(kimlik) })
    return { durum: yanit.status, govde: await yanit.json() }
  }
  const ayirt = async (barkod, eczaneKodu, kimlik = AYSE, ekstra = {}) => {
    const yanit = await fetch(`${s.taban}/ayirt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...kimlikBasligi(kimlik) },
      body: JSON.stringify({ barkod, eczaneKodu, ...ekstra }),
    })
    assert.equal(yanit.status, 201)
    return (await yanit.json()).ayirtmaKodu
  }

  it('kimlik yoksa 401 KIMLIK_YOK', async () => {
    const yanit = await fetch(`${s.taban}/ayirtmalarim`)
    assert.equal(yanit.status, 401)
    assert.equal((await yanit.json()).kod, 'KIMLIK_YOK')
  })

  it('kayit yoksa bos liste doner', async () => {
    const { durum, govde } = await getir('/ayirtmalarim')
    assert.equal(durum, 200)
    assert.deepEqual(govde, { ayirtmalar: [] })
  })

  it('en yeni ustte, ilac ve eczane adi ve kalan dakika ile doner', async () => {
    const ilk = await ayirt(GLUKOFEN, 'ECZ-34-001')
    s.depo.saatiIlerlet(5)
    const ikinci = await ayirt(PAROL, 'ECZ-06-001')
    const { govde } = await getir('/ayirtmalarim')
    assert.deepEqual(govde.ayirtmalar.map((a) => a.ayirtmaKodu), [ikinci, ilk])
    const [son, eski] = govde.ayirtmalar
    assert.equal(son.durum, 'BEKLIYOR')
    assert.equal(son.eczaneAd, 'Kızılay Eczanesi')
    assert.match(son.ilacAd, /Parol/)
    assert.ok(son.kalanDakika >= 59 && son.kalanDakika <= 60) // saniye yuvarlamasi
    assert.ok(eski.kalanDakika >= 54 && eski.kalanDakika <= 55)
  })

  it('suresi dolan ayirtma SURESI_DOLDU olarak kapanir ve listede kalir', async () => {
    const kod = await ayirt(GLUKOFEN, 'ECZ-34-001')
    s.depo.saatiIlerlet(61)
    const { govde } = await getir('/ayirtmalarim')
    assert.equal(govde.ayirtmalar[0].ayirtmaKodu, kod)
    assert.equal(govde.ayirtmalar[0].durum, 'SURESI_DOLDU')
    assert.equal(govde.ayirtmalar[0].kalanDakika, 0)
  })

  it('30 gunden eski ayirtma listede yoktur', async () => {
    await ayirt(GLUKOFEN, 'ECZ-34-001')
    s.depo.saatiIlerlet(29 * 24 * 60)
    assert.equal((await getir('/ayirtmalarim')).govde.ayirtmalar.length, 1)
    s.depo.saatiIlerlet(2 * 24 * 60)
    assert.equal((await getir('/ayirtmalarim')).govde.ayirtmalar.length, 0)
  })

  it('baska hastanin ayirtmasi gorunmez', async () => {
    await ayirt(GLUKOFEN, 'ECZ-34-001', ELIF)
    assert.deepEqual((await getir('/ayirtmalarim', AYSE)).govde.ayirtmalar, [])
    assert.equal((await getir('/ayirtmalarim', ELIF)).govde.ayirtmalar.length, 1)
  })

  it('yakin hastaId ile hastanin listesini gorur; yakin olmayan 403, hastaId yoksa hasta olmayan 400', async () => {
    await ayirt(GLUKOFEN, 'ECZ-34-001', AYSE)
    const yakin = await getir('/ayirtmalarim?hastaId=1', MEHMET)
    assert.equal(yakin.durum, 200)
    assert.equal(yakin.govde.ayirtmalar.length, 1)
    assert.equal((await getir('/ayirtmalarim?hastaId=1', ELIF)).durum, 403)
    assert.equal((await getir('/ayirtmalarim', DOKTOR)).durum, 400)
    assert.equal((await getir('/ayirtmalarim?hastaId=abc', AYSE)).durum, 400)
  })

  it('yakin, ilac ekleme yetkisi kapaliyken de listeyi gorur (salt okuma)', async () => {
    await ayirt(GLUKOFEN, 'ECZ-34-001', AYSE)
    s.depo.yakinAyarla(1, MEHMET, false)
    assert.equal((await getir('/ayirtmalarim?hastaId=1', MEHMET)).durum, 200)
  })

  it('iptal edilen ayirtma IPTAL olarak listelenir', async () => {
    const kod = await ayirt(GLUKOFEN, 'ECZ-34-001')
    await fetch(`${s.taban}/ayirt/${kod}/iptal`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...kimlikBasligi(AYSE) }, body: '{}' })
    assert.equal((await getir('/ayirtmalarim')).govde.ayirtmalar[0].durum, 'IPTAL')
  })

  it('yalniz GET kabul eder (405) ve SOAP kontratinda yoktur', async () => {
    const yanit = await fetch(`${s.taban}/ayirtmalarim`, { method: 'POST', headers: kimlikBasligi(AYSE) })
    assert.equal(yanit.status, 405)
    const { durum } = await soapCagir(s.taban, 'HastaAyirtmalari', {})
    assert.equal(durum, 500)
  })
})
