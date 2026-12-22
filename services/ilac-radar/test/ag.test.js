import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { dinlemeAdresi, VARSAYILAN_HOST } from '../src/ortak/ag.js'

describe('Dinleme adresi', () => {
  it('varsayilan yalniz 127.0.0.1 (RADAR_HOST/ECZANE_HOST/KAYIT_HOST verilmezse)', () => {
    assert.equal(VARSAYILAN_HOST, '127.0.0.1')
    for (const bos of [undefined, '', '   ']) assert.equal(dinlemeAdresi(bos), '127.0.0.1')
  })

  it('acikca verilen adres kullanilir', () => {
    assert.equal(dinlemeAdresi('0.0.0.0'), '0.0.0.0')
    assert.equal(dinlemeAdresi(' ::1 '), '::1')
  })
})
