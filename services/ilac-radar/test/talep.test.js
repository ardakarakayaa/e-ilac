import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { GLIFOR, GLUKOFEN, PAROL, soapCagir, sunucuBaslat } from './yardimci.js'

describe('Karsilanamayan talep ve talep haritasi', () => {
  let s
  beforeEach(async () => { s = await sunucuBaslat() })
  afterEach(() => s.kapat())

  const getir = async (yol) => {
    const yanit = await fetch(`${s.taban}${yol}`)
    return { durum: yanit.status, govde: await yanit.json() }
  }

  it('stok yoksa ve ilce verilmisse talep kaydedilir, yanit etkilenmez', async () => {
    // Glifor Istanbul'daki tek eczanede (ECZ-34-001) stokta degil
    const { durum, govde } = await getir(`/stok?barkod=${GLIFOR}&il=Istanbul&ilce=Kadikoy`)
    assert.equal(durum, 200)
    assert.equal(govde.eczaneler[0].adet, 0)
    assert.equal(s.depo.talepSayisi(), 1)
  })

  it('ilce verilmezse veya stok varsa talep kaydedilmez', async () => {
    await getir(`/stok?barkod=${GLIFOR}&il=Istanbul`)
    await getir(`/stok?barkod=${GLUKOFEN}&il=Istanbul&ilce=Kadikoy`) // Moda'da 6 adet var
    assert.equal(s.depo.talepSayisi(), 0)
  })

  it('SOAP StokSorgula ilce ile talep kaydeder', async () => {
    await soapCagir(s.taban, 'StokSorgula', { barkod: GLIFOR, il: 'Istanbul', ilce: 'Kadikoy' })
    assert.equal(s.depo.talepSayisi(), 1)
  })

  it('talep yazilamazsa arama yine de basarili doner', async () => {
    s.depo.talepYazmayiBozGeriAl(true)
    const { durum } = await getir(`/stok?barkod=${GLIFOR}&il=Istanbul&ilce=Kadikoy`)
    assert.equal(durum, 200)
    assert.equal(s.depo.talepSayisi(), 0)
  })

  it('GET /talep-haritasi il ve ilceye gore gruplanmis satirlar doner', async () => {
    await getir(`/stok?barkod=${GLIFOR}&il=Istanbul&ilce=Kadikoy`)
    await getir(`/stok?barkod=${GLIFOR}&il=istanbul&ilce=kadikoy`)
    await getir(`/stok?barkod=${PAROL}&il=Izmir&ilce=Karsiyaka`)
    const istanbul = await getir('/talep-haritasi?il=Istanbul')
    assert.equal(istanbul.durum, 200)
    assert.equal(istanbul.govde.talepler.length, 1)
    assert.deepEqual(
      [istanbul.govde.talepler[0].il, istanbul.govde.talepler[0].ilce, istanbul.govde.talepler[0].ilacAd, istanbul.govde.talepler[0].karsilanmayanSayisi],
      ['İstanbul', 'Kadıköy', 'Glifor 1000 mg', 2],
    )
    assert.equal((await getir('/talep-haritasi')).govde.talepler.length, 2) // il yok: tum iller
    assert.equal((await getir('/talep-haritasi?il=Izmir&ilce=Bornova')).govde.talepler.length, 0)
  })

  it('gecersiz il (cok uzun) ve ilce 400 doner', async () => {
    assert.equal((await getir(`/talep-haritasi?il=${'a'.repeat(41)}`)).durum, 400)
    assert.equal((await getir(`/stok?barkod=${GLIFOR}&il=Istanbul&ilce=${'a'.repeat(61)}`)).durum, 400)
  })
})
