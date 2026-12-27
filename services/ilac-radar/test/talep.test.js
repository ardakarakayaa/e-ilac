import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { ADMIN, AYSE, ECZACI1, GLIFOR, GLUKOFEN, PAROL, kimlikBasligi, soapCagir, sunucuBaslat } from './yardimci.js'
import { sahteDepoOlustur } from './sahte-depo.js'
import { yerelKaynak } from '../src/veri/stokKaynagi.js'

describe('Karsilanamayan talep ve talep haritasi', () => {
  let s
  beforeEach(async () => { s = await sunucuBaslat() })
  afterEach(() => s.kapat())

  const getir = async (yol, kimlik = null, rol) => {
    const yanit = await fetch(`${s.taban}${yol}`, { headers: kimlikBasligi(kimlik, rol) })
    return { durum: yanit.status, govde: await yanit.json() }
  }
  const harita = (yol, kimlik = ADMIN, rol = 'ADMIN') => getir(yol, kimlik, rol)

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
    const istanbul = await harita('/talep-haritasi?il=Istanbul')
    assert.equal(istanbul.durum, 200)
    assert.equal(istanbul.govde.talepler.length, 1)
    assert.deepEqual(
      [istanbul.govde.talepler[0].il, istanbul.govde.talepler[0].ilce, istanbul.govde.talepler[0].ilacAd, istanbul.govde.talepler[0].karsilanmayanSayisi],
      ['İstanbul', 'Kadıköy', 'Glifor 1000 mg', 2],
    )
    assert.equal((await harita('/talep-haritasi')).govde.talepler.length, 2) // il yok: tum iller
    assert.equal((await harita('/talep-haritasi?il=Izmir&ilce=Bornova')).govde.talepler.length, 0)
  })

  it('talep haritasi kimlik ister; hasta 403, eczaci yalniz kendi il/ilcesini gorur', async () => {
    await getir(`/stok?barkod=${GLIFOR}&il=Istanbul&ilce=Kadikoy`)
    await getir(`/stok?barkod=${PAROL}&il=Manisa&ilce=Sehzadeler`)
    assert.equal((await getir('/talep-haritasi?il=Istanbul')).durum, 401)
    assert.equal((await harita('/talep-haritasi?il=Istanbul', AYSE, 'HASTA')).durum, 403)
    const eczaci = await harita('/talep-haritasi', ECZACI1, 'ECZACI')
    assert.equal(eczaci.durum, 200)
    assert.equal(eczaci.govde.talepler.every((t) => t.il === 'Manisa' && t.ilce === 'Şehzadeler'), true)
    assert.equal(eczaci.govde.talepler.some((t) => t.il === 'İstanbul'), false)
  })

  it('talep haritasi satirina ilcenin eczane konumlarindan merkez konumu eklenir; eczanesiz ilcede alan yoktur', async () => {
    await getir(`/stok?barkod=${GLIFOR}&il=Istanbul&ilce=Kadikoy`)
    await getir(`/stok?barkod=${GLIFOR}&il=Istanbul&ilce=Besiktas`) // katalogda Besiktas eczanesi yok
    const { govde } = await harita('/talep-haritasi?il=Istanbul')
    const kadikoy = govde.talepler.find((t) => t.ilce === 'Kadıköy')
    assert.deepEqual([kadikoy.merkezEnlem, kadikoy.merkezBoylam], [40.9869, 29.0256])
    const besiktas = govde.talepler.find((t) => t.ilce === 'Besiktas')
    assert.equal('merkezEnlem' in besiktas, false)
    assert.equal('merkezBoylam' in besiktas, false)
  })

  it('gecersiz il (cok uzun) ve ilce 400 doner', async () => {
    assert.equal((await harita(`/talep-haritasi?il=${'a'.repeat(41)}`)).durum, 400)
    assert.equal((await getir(`/stok?barkod=${GLIFOR}&il=Istanbul&ilce=${'a'.repeat(61)}`)).durum, 400)
  })
})

// Ulasilamayan eczane: stok kaynagi o eczanenin anahtarini hic dondurmez (uzak kaynakla ayni sozlesme).
describe('Talep kurali: ulasilamayan eczane varken talep kaydedilmez', () => {
  const kaynakOlustur = (ulasilamayanlar) => ({
    ...yerelKaynak,
    async stoklar(barkodlar, eczaneKodlari, secenek) {
      const sonuc = await yerelKaynak.stoklar(barkodlar, eczaneKodlari, secenek)
      for (const b of barkodlar) for (const k of ulasilamayanlar) delete sonuc[b][k]
      return sonuc
    },
  })
  let s
  afterEach(() => s.kapat())
  const ara = async (barkod = GLIFOR) => {
    const yanit = await fetch(`${s.taban}/stok?barkod=${barkod}&il=Manisa&ilce=Yunusemre`)
    return { durum: yanit.status, govde: await yanit.json() }
  }

  it('tum eczanelere ulasildi, stok yok: talep kaydedilir (Glifor Manisa\'da yok)', async () => {
    s = await sunucuBaslat(sahteDepoOlustur({ kaynak: kaynakOlustur([]) }))
    const { govde } = await ara()
    assert.equal(govde.eczaneler.length, 1)
    assert.equal(govde.eczaneler[0].ilce, 'Yunusemre')
    assert.equal(s.depo.talepSayisi(), 1)
  })

  it('bir eczane ulasilamaz, digerlerinde stok yok: talep kaydedilmez, arama yine de 200 doner', async () => {
    s = await sunucuBaslat(sahteDepoOlustur({ kaynak: kaynakOlustur(['ECZ-45-002']) }))
    const { durum, govde } = await ara()
    assert.equal(durum, 200)
    assert.equal(govde.eczaneler.length, 0) // ulasilamayan ilce eczanesi sonuctan duser
    assert.equal(s.depo.talepSayisi(), 0)
  })

  it('SOAP StokSorgula da ulasilamayan eczane varken talep kaydetmez', async () => {
    s = await sunucuBaslat(sahteDepoOlustur({ kaynak: kaynakOlustur(['ECZ-45-002']) }))
    await soapCagir(s.taban, 'StokSorgula', { barkod: GLIFOR, il: 'Manisa', ilce: 'Yunusemre' })
    assert.equal(s.depo.talepSayisi(), 0)
  })

  it('hicbir eczaneye ulasilamazsa da talep kaydedilmez', async () => {
    s = await sunucuBaslat(sahteDepoOlustur({ kaynak: kaynakOlustur(['ECZ-45-001', 'ECZ-45-002', 'ECZ-45-003', 'ECZ-45-004', 'ECZ-45-005', 'ECZ-45-006']) }))
    const { govde } = await ara()
    assert.deepEqual(govde.eczaneler, [])
    assert.equal(s.depo.talepSayisi(), 0)
  })

  it('ulasilamayan eczane olsa bile stoklu eczane varsa talep zaten kaydedilmez', async () => {
    s = await sunucuBaslat(sahteDepoOlustur({ kaynak: kaynakOlustur(['ECZ-45-002']) }))
    await ara(PAROL) // Parol Manisa'da stokta
    assert.equal(s.depo.talepSayisi(), 0)
  })
})
