// Gerçek EIlacDB ile entegrasyon testi (database/08 + 13 kurulu olmalı). Yalnız OKUR ve kayıt değiştirmeyen
// ret senaryolarını dener. Veritabanı yoksa atlanır; YAKIN_DB_TEST=0 ile zorla atlanır.
import assert from 'node:assert/strict'
import { after, describe, test } from 'node:test'
import { envYukle, havuz, kapat } from '../src/veri/baglanti.js'
import * as depo from '../src/veri/depo.js'
import { islerOlustur } from '../src/is/isler.js'

envYukle()
let atla = process.env.YAKIN_DB_TEST === '0' ? 'YAKIN_DB_TEST=0' : false
if (!atla) {
  try {
    await havuz()
  } catch (e) {
    atla = `veritabanı yok: ${e.message}`
  }
}

describe('YakinServisi + EIlacDB', { skip: atla }, () => {
  const isler = islerOlustur({ depo })
  after(() => kapat())

  test('Mehmet (3) annesi Ayşe’yi görür; durum ve matris okunur', async () => {
    const { hastalar } = await isler.hastalarim({ kullanici: { id: 3, rol: 'YAKIN' } })
    assert.ok(hastalar.some((h) => h.hastaId === 1 && h.taraf === 'YAKIN'))
    assert.ok(hastalar.some((h) => h.taraf === 'HASTA' && h.adSoyad === 'Mehmet Yılmaz'))
    const d = await isler.durum({ kullanici: { id: 3, rol: 'YAKIN' }, hastaId: '1', sorgu: new URLSearchParams() })
    assert.match(d.bugun, /^\d{4}-\d{2}-\d{2}$/)
    const m = await isler.yakinlar({ kullanici: { id: 2, rol: 'HASTA' }, hastaId: '1' })
    assert.equal(m.onayModu, 'ORTAK')
    assert.ok(m.matris.some((s) => s.kullaniciId === 3 && s.dozOnay === 'EVET'))
  })

  test('ret senaryoları kayıt değiştirmez', async () => {
    await assert.rejects(depo.yakinEkle({ hastaId: 1, islemYapanId: 3, eposta: 'admin@eilac.local', iliski: 'DIGER' }), { number: 50101 })
    await assert.rejects(depo.onayModuGuncelle({ hastaId: 3, islemYapanId: 5, onayModu: 'ORTAK' }), { number: 50107 })
    await assert.rejects(depo.yakinKaldir({ hastaId: 3, islemYapanId: 5, yakinKullaniciId: 5 }), { number: 50107 })
  })
})
