import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { etiketSec, etkenAdaylari, openFdaKaynak } from '../src/is/openfda.js'

describe('OpenFDA etken eşlemesi', () => {
  test('Türkçe ve INN adları İngilizce FDA adına çevrilir; kombinasyon atlanır', () => {
    assert.deepEqual(etkenAdaylari('Parasetamol').map((s) => s.toLocaleLowerCase('en-US')), ['parasetamol', 'acetaminophen'])
    assert.equal(etkenAdaylari('Metformin').includes('Metformin'), true)
    assert.deepEqual(etkenAdaylari('paracetamol, combinations excl. psycholeptics'), [])
    assert.deepEqual(etkenAdaylari('fat/carbohydrates/proteins/minerals/vitamins, combinations'), [])
  })

  test('tek etkenli etiket seçilir, kombinasyon ürün atlanır', () => {
    const secilen = etiketSec([
      { openfda: { generic_name: ['SITAGLIPTIN AND METFORMIN HYDROCHLORIDE'] } },
      { openfda: { generic_name: ['METFORMIN HYDROCHLORIDE'] }, indications_and_usage: ['ok'] },
    ], 'metformin')
    assert.deepEqual(secilen.openfda.generic_name, ['METFORMIN HYDROCHLORIDE'])
  })

  test('ilk sonuç kombinasyon olsa da tek etkenli etiket döner', async () => {
    const fetchFn = async () => ({
      ok: true,
      json: async () => ({
        results: [
          {
            openfda: { generic_name: ['SITAGLIPTIN AND METFORMIN HYDROCHLORIDE'] },
            indications_and_usage: ['Combination product indication text that is long enough.'],
          },
          {
            openfda: { generic_name: ['METFORMIN HYDROCHLORIDE'] },
            indications_and_usage: ['Used to improve glycemic control in adults with type 2 diabetes mellitus.'],
            dosage_and_administration: ['The usual starting dose is 500 mg twice a day with meals.'],
          },
        ],
      }),
    })
    const kaynak = await openFdaKaynak({ etkenMadde: 'Metformin', form: 'TABLET' }, fetchFn)
    assert.match(kaynak.indications, /type 2 diabetes/)
    assert.equal(kaynak.url, 'https://open.fda.gov/apis/drug/label/')
  })

  test('ağızdan alınan formda oftalmik etiket seçilmez', () => {
    const secilen = etiketSec([
      { openfda: { generic_name: ['FLURBIPROFEN SODIUM'], route: ['OPHTHALMIC'] }, indications_and_usage: ['ophthalmic solution'] },
      { openfda: { generic_name: ['FLURBIPROFEN'], route: ['ORAL'] }, indications_and_usage: ['tablets for pain'] },
    ], 'flurbiprofen', 'FILM TABLET')
    assert.deepEqual(secilen.openfda.generic_name, ['FLURBIPROFEN'])
  })
})
