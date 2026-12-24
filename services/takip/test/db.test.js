// Gerçek EIlacDB ile entegrasyon testi (database/08_ornek_veri.sql + 11_doz_rapor_takip.sql kurulu olmalı).
// Veritabanı ayarları yoksa veya bağlanılamazsa atlanır; TAKIP_DB_TEST=0 ile zorla atlanır.
// Yalnız OKUR ve kayıt değiştirmeyen ret senaryolarını dener.
import assert from 'node:assert/strict'
import { after, describe, test } from 'node:test'
import { envYukle, havuz, kapat } from '../src/veri/baglanti.js'
import * as depo from '../src/veri/depo.js'
import { takipIsleriOlustur } from '../src/is/takip.js'

envYukle()
let atla = process.env.TAKIP_DB_TEST === '0' ? 'TAKIP_DB_TEST=0' : false
if (!atla) {
  try {
    await havuz()
  } catch (e) {
    atla = `veritabanı yok: ${e.message}`
  }
}

describe('TakipServisi + EIlacDB', { skip: atla }, () => {
  const takip = takipIsleriOlustur(depo)
  after(() => kapat())

  test('Ayşe (2): raporlu reçete, iki ilaç, tarih biçimleri', async () => {
    const r = await takip.raporluIlaclar({ kullanici: { id: 2, rol: 'HASTA' }, hastaId: '1' })
    assert.equal(r.raporlar.length, 1)
    assert.equal(r.raporlar[0].ilaclar.length, 2)
    assert.match(r.raporlar[0].raporBitis, /^\d{4}-\d{2}-\d{2}$/)
    assert.match(r.bugun, /^\d{4}-\d{2}-\d{2}$/)
  })

  test('raporlu ilacı olmayan hasta (Deniz, 3): boş liste, bugun dolu', async () => {
    const r = await takip.raporluIlaclar({ kullanici: { id: 5, rol: 'HASTA' }, hastaId: '3' })
    assert.deepEqual(r.raporlar, [])
    assert.match(r.bugun, /^\d{4}-\d{2}-\d{2}$/)
  })

  test('Dr. Can (4) panelinde Ayşe var; Elif (5) Ayşe raporunu göremez', async () => {
    const { hastalar } = await takip.doktorHastalari({ kullanici: { id: 4, rol: 'DOKTOR' } })
    assert.ok(hastalar.some((h) => h.hastaId === 1))
    await assert.rejects(takip.raporluIlaclar({ kullanici: { id: 5, rol: 'HASTA' }, hastaId: '1' }), { kod: 'YETKI_YOK' })
  })

  test('ret senaryoları kayıt değiştirmez', async () => {
    await assert.rejects(depo.raporUzat({ receteId: 1, kullaniciId: 2, yeniBitis: '2099-01-01' }), { number: 50062 })
    await assert.rejects(depo.kontrolGuncelle({ receteId: 1, kullaniciId: 5, kontrolTarihi: '2099-01-01' }), { number: 50062 })
  })

  test('vital: Ayşe (2) ölçümlerini görür; doktor ölçüm giremez (kayıt değiştirmez)', async () => {
    const r = await takip.vitaller({ kullanici: { id: 2, rol: 'HASTA' }, hastaId: '1', sorgu: new URLSearchParams('gun=30') })
    assert.ok(r.turler.some((t) => t.kod === 'KAN_SEKERI' && t.kritikSayisi >= 1))
    await assert.rejects(depo.vitalKaydet({ hastaId: 1, kullaniciId: 4, tur: 'NABIZ', deger: 80, kaynak: 'MANUEL' }), { number: 50141 })
    await assert.rejects(depo.vitalKaydet({ hastaId: 1, kullaniciId: 2, tur: 'ATES', deger: 375, kaynak: 'MANUEL' }), { number: 50143 })
  })

  test('KPI panosu okunur (DOKTOR)', async () => {
    const r = await takip.kpi({ kullanici: { id: 4, rol: 'DOKTOR' }, sorgu: new URLSearchParams() })
    assert.ok('tedaviUyumOrani' in r.panel)
    assert.ok(Array.isArray(r.aylik))
    assert.equal(typeof r.veri.guncelMi, 'boolean')
  })

  test('bildirim kutusu okunur', async () => {
    const r = await depo.bildirimler({ kullaniciId: 2, yalnizOkunmamis: false, limit: 5 })
    assert.ok(Array.isArray(r.bildirimler))
    assert.equal(typeof r.okunmamisSayisi, 'number')
  })
})
