// İş katmanı yardımcıları (veritabanı gerektirmez).
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { doktorSiralama, kimlik, oncelik, receteUyarilari, tarih, trTarih, vitalMesaji } from '../src/is/takip.js'
import { yerelZaman } from '../src/is/zaman.js'
import { hataCevir } from '../src/is/hatalar.js'

describe('girdi denetimi', () => {
  test('kimlik ve tarih', () => {
    assert.equal(kimlik('12', 'x'), 12)
    assert.throws(() => kimlik('0', 'x'), { kod: 'GECERSIZ_ISTEK' })
    assert.throws(() => kimlik('1.5', 'x'), { kod: 'GECERSIZ_ISTEK' })
    assert.throws(() => kimlik('99999999999', 'x'), { kod: 'GECERSIZ_ISTEK' })
    assert.equal(tarih('2026-12-31', 't'), '2026-12-31')
    assert.equal(tarih(undefined, 't', { zorunlu: false }), null)
    for (const t of ['2026-13-01', '2026-02-29', '31.12.2026', '2026-1-1']) assert.throws(() => tarih(t, 't'), { kod: 'GECERSIZ_ISTEK' })
    assert.equal(trTarih('2026-12-05'), '05.12.2026')
  })
})

describe('uyarılar', () => {
  const temel = { raporDurumu: 'GECERLI', raporKalanGun: 40, raporBitis: '2027-01-10', kontrolDurumu: 'PLANLANDI', kontrolTarihi: '2026-12-30', kontrolKalanGun: 29, ilaclar: [] }
  test('rapor bitti KRITIK, kontrol geçti UYARI, sıralama önem sırasına göre', () => {
    const u = receteUyarilari({ ...temel, raporDurumu: 'RAPOR_BITTI', raporKalanGun: -2, raporBitis: '2026-11-29', kontrolDurumu: 'GECTI', kontrolTarihi: '2026-11-25' })
    assert.deepEqual(u.map((x) => [x.kod, x.seviye]), [['RAPOR_BITTI', 'KRITIK'], ['KONTROL_GECTI', 'UYARI']])
    assert.match(u[0].mesaj, /29\.11\.2026 tarihinde bitti/)
  })
  test('rapor bugün bitiyorsa "bugün son gün", geçerli raporda uyarı yok', () => {
    assert.match(receteUyarilari({ ...temel, raporDurumu: 'YENILEME_YAKLASIYOR', raporKalanGun: 0 })[0].mesaj, /bugün son gün/)
    assert.deepEqual(receteUyarilari(temel), [])
  })
  test('ilaç bitti KRITIK', () => {
    const u = receteUyarilari({ ...temel, ilaclar: [{ ilacId: 1, ilacAd: 'Glifor', stokDurumu: 'BITTI' }] })
    assert.deepEqual(u.map((x) => x.kod), ['STOK_BITTI'])
  })
})

describe('doktor paneli önceliği', () => {
  test('YUKSEK / ORTA / NORMAL', () => {
    assert.equal(oncelik({ raporKalanGun: 5, kontrolKalanGun: 30, kritikStokIlacSayisi: 0 }), 'YUKSEK')
    assert.equal(oncelik({ raporKalanGun: 60, kontrolKalanGun: -1, kritikStokIlacSayisi: 0 }), 'YUKSEK')
    assert.equal(oncelik({ raporKalanGun: 12, kontrolKalanGun: null, kritikStokIlacSayisi: 0 }), 'ORTA')
    assert.equal(oncelik({ raporKalanGun: 60, kontrolKalanGun: 30, kritikStokIlacSayisi: 0 }), 'NORMAL')
  })
})

describe('doktor paneli sıralaması', () => {
  test('kritik stoklu hasta, raporu daha erken biten ama stoğu yeterli hastanın önüne geçer', () => {
    const h = (ad, raporKalanGun, kontrolKalanGun, kritikStokIlacSayisi) => {
      const x = { hastaAdSoyad: ad, raporKalanGun, kontrolKalanGun, kritikStokIlacSayisi }
      return { ...x, oncelik: oncelik(x) }
    }
    const liste = [
      h('Normal', 60, 30, 0),
      h('Rapor 12 gün', 12, null, 0), // ORTA
      h('Kritik stok', 90, 40, 1), // YUKSEK
      h('Rapor 5 gün', 5, 20, 0), // YUKSEK
      h('İki kritik', 90, 40, 2), // YUKSEK, daha çok kritik ilaç
    ].sort(doktorSiralama)
    assert.deepEqual(liste.map((x) => x.hastaAdSoyad), ['İki kritik', 'Kritik stok', 'Rapor 5 gün', 'Rapor 12 gün', 'Normal'])
  })
  test('servis cevabı sıralı döner', async () => {
    const { takipIsleriOlustur } = await import('../src/is/takip.js')
    const takip = takipIsleriOlustur({
      doktorHastalari: async () => [
        { hastaAdSoyad: 'A', raporKalanGun: 3, kontrolKalanGun: 10, kritikStokIlacSayisi: 0 },
        { hastaAdSoyad: 'B', raporKalanGun: 100, kontrolKalanGun: 50, kritikStokIlacSayisi: 1 },
        { hastaAdSoyad: 'C', raporKalanGun: 100, kontrolKalanGun: 50, kritikStokIlacSayisi: 0 },
      ],
    })
    const { hastalar } = await takip.doktorHastalari({ kullanici: { id: 4, rol: 'DOKTOR' } })
    assert.deepEqual(hastalar.map((x) => x.hastaAdSoyad), ['B', 'A', 'C'])
  })
})

describe('vital mesajı ve zaman', () => {
  test('düşük değer ve bildirim yokken mesaj', () => {
    const m = vitalMesaji({ ad: 'Oksijen Satürasyonu', deger: 88, birim: '%', kritikAlt: 92, kritikUst: 100, durum: 'DUSUK', bildirimSayisi: 0 })
    assert.equal(m, 'Oksijen Satürasyonu 88 % normal aralığın (92-100) altında. Şikâyetiniz varsa doktorunuza danışın.')
  })
  test('ölçüm zamanı biçimleri', () => {
    assert.equal(yerelZaman(undefined), null)
    assert.equal(yerelZaman('2026-12-01T08:05'), '2026-12-01T08:05:00')
    assert.equal(yerelZaman('2026-12-01T05:05:00Z'), '2026-12-01T08:05:00')
    assert.throws(() => yerelZaman('01.12.2026 08:05', 'olcumZamani'), /olcumZamani/)
  })
})

describe('hata eşleme', () => {
  test('SQL numaraları ve bilinmeyen hata', () => {
    const sql = (n) => Object.assign(new Error('m'), { number: n })
    assert.equal(hataCevir(sql(50062)).http, 403)
    assert.equal(hataCevir(sql(50061)).http, 409)
    assert.equal(hataCevir(sql(50064)).http, 400)
    assert.equal(hataCevir(sql(50060)).http, 404)
    assert.equal(hataCevir(sql(50140)).http, 404)
    assert.equal(hataCevir(sql(50141)).http, 403)
    assert.equal(hataCevir(sql(50143)).http, 400)
    assert.equal(hataCevir(sql(50146)).http, 400)
    assert.equal(hataCevir(sql(8134)).kod, 'SUNUCU_HATASI')
  })
})
