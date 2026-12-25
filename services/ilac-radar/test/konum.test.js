import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { GLUKOFEN, PAROL, etiket, soapCagir, sunucuBaslat } from './yardimci.js'
import { radarOlustur } from '../src/is/radar.js'

describe('Eczane konumu (enlem/boylam) stok ve muadil yanitinda', () => {
  let s
  beforeEach(async () => { s = await sunucuBaslat() })
  afterEach(() => s.kapat())

  const getir = async (yol) => (await fetch(`${s.taban}${yol}`)).json()

  it('GET /stok her eczane icin enlem ve boylam doner (konum istenmese de)', async () => {
    const govde = await getir(`/stok?barkod=${GLUKOFEN}&il=Manisa`)
    assert.ok(govde.eczaneler.length > 0)
    for (const e of govde.eczaneler) {
      assert.equal(typeof e.enlem, 'number')
      assert.equal(typeof e.boylam, 'number')
      assert.equal(e.mesafeKm, undefined)
    }
    const sehzadeler = govde.eczaneler.find((e) => e.eczaneKodu === 'ECZ-45-001')
    assert.deepEqual([sehzadeler.enlem, sehzadeler.boylam], [38.6191, 27.4289])
  })

  it('GET /muadil eczane konumunu da tasir', async () => {
    const govde = await getir(`/muadil?barkod=${PAROL}&il=Ankara`)
    const eczaneler = govde.muadiller.flatMap((m) => m.eczaneler)
    assert.ok(eczaneler.length > 0)
    assert.ok(eczaneler.every((e) => typeof e.enlem === 'number' && typeof e.boylam === 'number'))
  })

  it('SOAP StokSorgula enlem ve boylam elemanlarini yazar', async () => {
    const { xml } = await soapCagir(s.taban, 'StokSorgula', { barkod: GLUKOFEN, il: 'Ankara' })
    assert.equal(etiket(xml, 'enlem'), '39.9208')
    assert.equal(etiket(xml, 'boylam'), '32.8541')
  })

  it('katalogda konumu olmayan eczanede alanlar hic yoktur', async () => {
    const depo = {
      ilacBul: async () => ({ ilacId: 1, barkod: GLUKOFEN, ad: 'X', etkenMadde: 'Y' }),
      eczaneleriListele: async () => [{ eczaneKodu: 'ECZ-99-001', ad: 'Konumsuz', il: 'Z', ilce: 'W', enlem: null, boylam: null, nobetciMi: false, guvenSkoru: null }],
      kullanilabilirStoklar: async () => ({ [GLUKOFEN]: { 'ECZ-99-001': 3 } }),
    }
    const { eczaneler } = await radarOlustur(depo).stokSorgula({ barkod: GLUKOFEN, il: 'Z' })
    assert.equal('enlem' in eczaneler[0], false)
    assert.equal('boylam' in eczaneler[0], false)
  })
})
