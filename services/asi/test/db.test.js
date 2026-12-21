// Gerçek EIlacDB ile entegrasyon testi (database/08 + 13 kurulu olmalı). Yalnız OKUR (takvim zaten üretilmiştir)
// ve kayıt değiştirmeyen ret senaryolarını dener. Veritabanı yoksa atlanır; ASI_DB_TEST=0 ile zorla atlanır.
import assert from 'node:assert/strict'
import { after, describe, test } from 'node:test'
import { envYukle, havuz, kapat } from '../src/veri/baglanti.js'
import * as depo from '../src/veri/depo.js'
import { islerOlustur } from '../src/is/isler.js'

envYukle()
let atla = process.env.ASI_DB_TEST === '0' ? 'ASI_DB_TEST=0' : false
if (!atla) {
  try {
    await havuz()
  } catch (e) {
    atla = `veritabanı yok: ${e.message}`
  }
}

describe('AsiServisi + EIlacDB', { skip: atla }, () => {
  const isler = islerOlustur({ depo })
  after(() => kapat())

  test('Elif (5) oğlu Deniz’in 2026 takvimini görür', async () => {
    const r = await isler.hasta({ kullanici: { id: 5, rol: 'HASTA' }, hastaId: '3' })
    assert.equal(r.tur, 'COCUK')
    assert.equal(r.ozet.toplam, 20)
    assert.ok(r.donemler.some((d) => d.ay === 9 && d.asilar.some((a) => a.dozEtiketi === 'EK DOZ')))
  })

  test('ret senaryoları kayıt değiştirmez', async () => {
    const [k] = await depo.asiKayitlari(3)
    await assert.rejects(depo.uygulandi({ asiKaydiId: k.asiKaydiId, kullaniciId: 3, uygulananTarih: '2026-01-01', kurum: null }), { number: 50111 })
  })
})
