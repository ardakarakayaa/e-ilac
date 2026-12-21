// DozService gRPC uçları: gerçek gRPC sunucusu + proto/doz.proto ile üretilen istemci + sahte depo.
// Veritabanı gerektirmez (CI'da çalışır).
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { grpc, sunucuBaslat } from './yardimci.js'
import { sahteDepoOlustur } from './sahte-depo.js'

const kod = grpc.status

describe('DozService', () => {
  let depo
  let s

  before(async () => {
    depo = sahteDepoOlustur({ simdi: '2026-12-01T14:00:00', bugun: '2026-12-01' })
    s = await sunucuBaslat(depo)
  })
  after(() => s.kapat())

  // Ayşe'nin bugünkü 08:00 Glifor dozu ve 20:00 dozu
  const dozBul = (zaman, kalemId = 1) => depo.dozlar.find((d) => d.kalemId === kalemId && d.orijinal === zaman)

  test('Ping veritabanı hazırsa "hazir" döner', async () => {
    assert.deepEqual(await s.cagir('Ping'), { durum: 'hazir' })
  })

  test('BugunkuDozlar: hasta kendi dozlarını görür, alanlar proto biçiminde', async () => {
    const { dozlar } = await s.cagir('BugunkuDozlar', { hasta_id: 1, kullanici_id: 2 })
    assert.equal(dozlar.length, 2)
    assert.equal(dozlar[0].ilac_ad, 'Glifor 1000 mg')
    assert.equal(dozlar[0].aclik_tokluk, 'TOK')
    assert.equal(dozlar[0].planlanan_zaman, '2026-12-01T08:00:00')
    assert.equal(dozlar[0].durum, 'BEKLIYOR')
    assert.equal(dozlar[0].gecikme_dakika, 360)
    assert.equal(typeof dozlar[0].doz_id, 'string') // int64 -> metin (longs: String)
  })

  test('BugunkuDozlar: yakın ve doktor görür, ilgisiz kullanıcı göremez', async () => {
    await s.cagir('BugunkuDozlar', { hasta_id: 1, kullanici_id: 3 })
    await s.cagir('BugunkuDozlar', { hasta_id: 1, kullanici_id: 4 })
    await assert.rejects(s.cagir('BugunkuDozlar', { hasta_id: 1, kullanici_id: 5 }), { code: kod.PERMISSION_DENIED })
  })

  test('BugunkuDozlar: olmayan hasta herkes için NOT_FOUND (önce varlık), eksik alan INVALID_ARGUMENT', async () => {
    await assert.rejects(s.cagir('BugunkuDozlar', { hasta_id: 999, kullanici_id: 1 }), { code: kod.NOT_FOUND })
    await assert.rejects(s.cagir('BugunkuDozlar', { hasta_id: 999, kullanici_id: 5 }), { code: kod.NOT_FOUND })
    await assert.rejects(s.cagir('DozGecmisi', { hasta_id: 999, kullanici_id: 2 }), { code: kod.NOT_FOUND })
    await assert.rejects(s.cagir('BugunkuDozlar', { hasta_id: 1 }), { code: kod.INVALID_ARGUMENT })
  })

  test('DozGecmisi: gun boşsa 30, aralık dışıysa INVALID_ARGUMENT', async () => {
    const { dozlar } = await s.cagir('DozGecmisi', { hasta_id: 1, kullanici_id: 2 })
    assert.ok(dozlar.length >= 4)
    assert.deepEqual(depo.cagrilar.at(-1), { islem: 'dozGecmisi', hastaId: 1, gun: 30 })
    await s.cagir('DozGecmisi', { hasta_id: 1, kullanici_id: 2, gun: 7 })
    assert.equal(depo.cagrilar.at(-1).gun, 7)
    await assert.rejects(s.cagir('DozGecmisi', { hasta_id: 1, kullanici_id: 2, gun: 91 }), { code: kod.INVALID_ARGUMENT })
  })

  test('DozErtele: varsayılan 15 dk, ilgisiz kullanıcı PERMISSION_DENIED, saatine çok varken FAILED_PRECONDITION', async () => {
    // Deniz'in 14:00 dozu (YAKIN modu): veli Elif (5) erteleyebilir, Ayşe (2) erteleyemez
    const d = dozBul('2026-12-01T14:00:00', 3)
    await assert.rejects(s.cagir('DozErtele', { doz_id: d.dozId, kullanici_id: 2 }), { code: kod.PERMISSION_DENIED })
    const cevap = await s.cagir('DozErtele', { doz_id: d.dozId, kullanici_id: 5 })
    assert.equal(cevap.yeni_zaman_iso, '2026-12-01T14:15:00')
    assert.match(cevap.mesaj, /14:15 saatine ertelendi/)
    assert.equal(depo.cagrilar.at(-1).dakika, 15)

    const aksam = dozBul('2026-12-01T20:00:00', 3)
    await assert.rejects(s.cagir('DozErtele', { doz_id: aksam.dozId, kullanici_id: 5, dakika: 15 }), {
      code: kod.FAILED_PRECONDITION,
      details: /60 dakikadan fazla/,
    })
  })

  test('DozErtele: toplam üst sınır ve geçersiz süre', async () => {
    const d = dozBul('2026-12-01T14:00:00', 3) // önceki testte 15 dk ertelendi (14:15, toplam 15)
    await s.cagir('DozErtele', { doz_id: d.dozId, kullanici_id: 5, dakika: 40 }) // 14:55, toplam 55
    // 14:55 + 70 = 16:05 -> toplam 125 > 120
    await assert.rejects(s.cagir('DozErtele', { doz_id: d.dozId, kullanici_id: 5, dakika: 70 }), {
      code: kod.FAILED_PRECONDITION,
      details: /en fazla 120 dakika/,
    })
    await assert.rejects(s.cagir('DozErtele', { doz_id: d.dozId, kullanici_id: 5, dakika: 121 }), { code: kod.INVALID_ARGUMENT })
    await assert.rejects(s.cagir('DozErtele', { doz_id: d.dozId, kullanici_id: 5, dakika: 3 }), { code: kod.INVALID_ARGUMENT })
  })

  test('DozAlindi: geç alınan doz GEC_ALINDI olur ve sonraki doz güvenli aralığa kaydırılır', async () => {
    // 08:00 dozu 14:00'te alındı -> 20:00 dozu 22:00'ye (480 dk) kayar; ertesi 08:00 zaten yeterince uzak
    const sabah = dozBul('2026-12-01T08:00:00')
    const cevap = await s.cagir('DozAlindi', { doz_id: sabah.dozId, isaretleyen_id: 2, zaman_iso: '' })
    assert.equal(cevap.durum, 'GEC_ALINDI')
    assert.equal(cevap.kaydirilan, 1)
    assert.equal(depo.cagrilar.at(-1).toleransDakika, 30) // DOZ_TOLERANS_DK alıma da iletilir
    assert.match(cevap.mesaj, /360 dk geç alındı/)
    const aksam = dozBul('2026-12-01T20:00:00')
    assert.equal(aksam.planlanan, '2026-12-01T22:00:00')
    assert.equal(aksam.kaydirma, 120)
    assert.equal(dozBul('2026-12-02T08:00:00').planlanan, '2026-12-02T08:00:00')
  })

  test('DozAlindi: aynı doz ikinci kez FAILED_PRECONDITION, yetkisiz PERMISSION_DENIED, olmayan NOT_FOUND', async () => {
    const sabah = dozBul('2026-12-01T08:00:00')
    await assert.rejects(s.cagir('DozAlindi', { doz_id: sabah.dozId, isaretleyen_id: 2 }), {
      code: kod.FAILED_PRECONDITION,
      details: 'Doz zaten işlenmiş.',
    })
    const yarin = dozBul('2026-12-02T08:00:00')
    await assert.rejects(s.cagir('DozAlindi', { doz_id: yarin.dozId, isaretleyen_id: 4 }), { code: kod.PERMISSION_DENIED })
    await assert.rejects(s.cagir('DozAlindi', { doz_id: 99999, isaretleyen_id: 2 }), { code: kod.NOT_FOUND })
  })

  test('DozAlindi: zaman_iso yerel veya ofsetli olabilir, ofsetli zaman Europe/Istanbul saatine çevrilir', async () => {
    const aksam = dozBul('2026-12-01T20:00:00', 3)
    await assert.rejects(
      s.cagir('DozAlindi', { doz_id: aksam.dozId, isaretleyen_id: 5, zaman_iso: '2026-12-01T19:30:00Z' }),
      { code: kod.INVALID_ARGUMENT, details: /gelecekte/ }, // 19:30Z = 22:30 yerel, şimdi 14:00
    )
    assert.equal(depo.cagrilar.at(-1).zaman, '2026-12-01T22:30:00')
    await assert.rejects(s.cagir('DozAlindi', { doz_id: aksam.dozId, isaretleyen_id: 5, zaman_iso: 'dun aksam' }), {
      code: kod.INVALID_ARGUMENT,
    })
    await assert.rejects(s.cagir('DozAlindi', { doz_id: aksam.dozId, isaretleyen_id: 5, zaman_iso: '2026-02-30T10:00' }), {
      code: kod.INVALID_ARGUMENT,
    })
  })

  test('UyarilariCalistir: hatırlatma + uyarı toplamı "yeni" alanında döner', async () => {
    const cevap = await s.cagir('UyarilariCalistir')
    assert.deepEqual(cevap, { yeni: 3, hatirlatma: 2, uyari: 1, kacirilan: 1 })
    assert.deepEqual(depo.cagrilar.at(-1).ayarlar, { onceDakika: 5, toleransDakika: 30, uyariAraligiDakika: 15, maxUyari: 3 })
  })

  test('Korelasyon kimliği metadata ile gelirse loglarda taşınır', async () => {
    const md = new grpc.Metadata()
    md.set('x-correlation-id', 'test-kor-123')
    await s.cagir('Ping', {}, md)
    assert.ok(s.loglar.some((l) => l.korelasyonId === 'test-kor-123' && l.islem === 'Ping'))
  })
})

describe('DozService tolerans ayarı', () => {
  test('DOZ_TOLERANS_DK değişince alım da aynı eşiği kullanır', async () => {
    const depo = sahteDepoOlustur({ simdi: '2026-12-01T09:00:00', bugun: '2026-12-01' })
    const s = await sunucuBaslat(depo, { ayarlar: { onceDakika: 5, toleransDakika: 90, uyariAraligiDakika: 15, maxUyari: 3 } })
    try {
      // 08:00 dozu 09:00'da (60 dk geç): tolerans 90 -> ALINDI, kaydırma yok
      const sabah = depo.dozlar.find((d) => d.kalemId === 1 && d.orijinal === '2026-12-01T08:00:00')
      const cevap = await s.cagir('DozAlindi', { doz_id: sabah.dozId, isaretleyen_id: 2 })
      assert.equal(cevap.durum, 'ALINDI')
      assert.equal(cevap.kaydirilan, 0)
      assert.equal(depo.cagrilar.at(-1).toleransDakika, 90)
      await s.cagir('UyarilariCalistir')
      assert.equal(depo.cagrilar.at(-1).ayarlar.toleransDakika, 90)
    } finally {
      await s.kapat()
    }
  })
})

describe('DozService hata eşleme', () => {
  test('veritabanı yoksa UNAVAILABLE, beklenmeyen hata iç ayrıntı sızdırmadan INTERNAL', async () => {
    const { DozHatasi } = await import('../src/is/hatalar.js')
    const depo = sahteDepoOlustur()
    depo.saglik = async () => {
      throw new DozHatasi('VERITABANI_YOK', 'Veritabanına bağlanılamadı.')
    }
    depo.hastaErisimi = async () => {
      throw new DozHatasi('VERITABANI_YOK', 'Veritabanına bağlanılamadı.')
    }
    depo.uyariTuru = async () => {
      throw new Error("Invalid object name 'dbo.GizliTablo'.")
    }
    const s = await sunucuBaslat(depo)
    try {
      assert.deepEqual(await s.cagir('Ping'), { durum: 'veritabani-yok' })
      await assert.rejects(s.cagir('BugunkuDozlar', { hasta_id: 1, kullanici_id: 2 }), { code: grpc.status.UNAVAILABLE })
      await assert.rejects(s.cagir('UyarilariCalistir'), (e) => {
        assert.equal(e.code, grpc.status.INTERNAL)
        assert.equal(e.details, 'Beklenmeyen bir hata oluştu.')
        return true
      })
      assert.ok(s.loglar.some((l) => l.seviye === 'error' && /GizliTablo/.test(l.hata)))
    } finally {
      await s.kapat()
    }
  })
})
