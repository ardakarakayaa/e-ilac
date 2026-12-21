// Gerçek EIlacDB ile entegrasyon testi (database/08_ornek_veri.sql + 11_doz_rapor_takip.sql kurulu olmalı).
// Veritabanı ayarları yoksa veya bağlanılamazsa atlanır; DOZ_DB_TEST=0 ile zorla atlanır.
// Yalnız OKUR ve kayıt değiştirmeyen ret senaryolarını dener (rol_uygulama DELETE yetkisi yoktur).
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { envYukle, havuz, kapat } from '../src/veri/baglanti.js'
import * as depo from '../src/veri/depo.js'
import { dozIsleriOlustur } from '../src/is/doz.js'

envYukle()
let atla = process.env.DOZ_DB_TEST === '0' ? 'DOZ_DB_TEST=0' : false
if (!atla) {
  try {
    await havuz()
  } catch (e) {
    atla = `veritabanı yok: ${e.message}`
  }
}

describe('DozServisi + EIlacDB', { skip: atla }, () => {
  const isler = dozIsleriOlustur(depo, { onceDakika: 5, toleransDakika: 30, uyariAraligiDakika: 15, maxUyari: 3 })
  before(() => {})
  after(() => kapat())

  test('erişim: Ayşe (2) ve yakını Mehmet (3) görür, Elif (5) göremez', async () => {
    assert.deepEqual(await depo.hastaErisimi(1, 2), { erisim: true, hastaVar: true })
    assert.deepEqual(await depo.hastaErisimi(1, 3), { erisim: true, hastaVar: true })
    assert.equal((await depo.hastaErisimi(1, 5)).erisim, false)
  })

  test('bugünkü dozlar ve geçmiş, zamanlar ofsetsiz yerel metin', async () => {
    const { dozlar } = await isler.bugunkuDozlar({ hasta_id: 1, kullanici_id: 2 })
    assert.ok(dozlar.length >= 1)
    assert.match(dozlar[0].planlanan_zaman, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/)
    const gecmis = await isler.dozGecmisi({ hasta_id: 1, kullanici_id: 2, gun: 7 })
    assert.ok(gecmis.dozlar.length > dozlar.length)
  })

  test('erteleme ret senaryoları kayıt değiştirmez', async () => {
    const { dozlar } = await isler.dozGecmisi({ hasta_id: 1, kullanici_id: 2, gun: 1 })
    const bekleyen = dozlar.find((d) => d.durum === 'BEKLIYOR')
    if (!bekleyen) return
    await assert.rejects(depo.dozErtele({ dozId: Number(bekleyen.doz_id), kullaniciId: 5, dakika: 15 }), { number: 50021 })
    await assert.rejects(depo.dozErtele({ dozId: Number(bekleyen.doz_id), kullaniciId: 2, dakika: 3 }), { number: 50051 })
  })
})
