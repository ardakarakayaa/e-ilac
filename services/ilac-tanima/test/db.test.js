// Gerçek EIlacDB ile entegrasyon testi (database/08 + 13 kurulu olmalı). Yalnız OKUR.
// Veritabanı yoksa atlanır; ILAC_TANIMA_DB_TEST=0 ile zorla atlanır. AI kullanılmaz (kural tabanlı özet).
import assert from 'node:assert/strict'
import { after, describe, test } from 'node:test'
import { envYukle, havuz, kapat } from '../src/veri/baglanti.js'
import * as depo from '../src/veri/depo.js'
import { islerOlustur } from '../src/is/isler.js'

envYukle()
let atla = process.env.ILAC_TANIMA_DB_TEST === '0' ? 'ILAC_TANIMA_DB_TEST=0' : false
if (!atla) {
  try {
    await havuz()
  } catch (e) {
    atla = `veritabanı yok: ${e.message}`
  }
}

describe('IlacTanimaServisi + EIlacDB', { skip: atla }, () => {
  const isler = islerOlustur({ depo, ai: null })
  after(() => kapat())

  test('Glifor barkodu ve karekodun GTIN-14 hâli aynı ilacı bulur', async () => {
    const a = await depo.barkodla('8699569090717', '8699569090717')
    const b = await depo.barkodla('8699569090717', '08699569090717')
    // TİTCK kataloğu aktarıldıysa ad büyük harfle ve ambalaj bilgisiyle gelir.
    assert.match(a.ad, /^glifor 1000 mg/i)
    assert.equal(a.barkod, '8699569090717')
    assert.equal(b.ilacId, a.ilacId)
  })

  test('adla arama ve kural tabanlı özet', async () => {
    const l = await depo.adlaAra('Parol', '500 mg')
    assert.ok(l.some((i) => i.ad.startsWith('Parol')))
    const o = await isler.ozet({ kullanici: { id: 2, rol: 'HASTA' }, ilacId: String(l[0].ilacId), sorgu: new URLSearchParams() })
    assert.equal(o.uretim.yontem, 'KURAL')
    assert.ok(o.sesliMetin.length > 20)
  })
})
