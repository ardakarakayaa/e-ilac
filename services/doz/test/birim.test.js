// Zaman, hata eşleme, ayarlar, zamanlayıcı ve bağlantı yapılandırması (veritabanı gerektirmez).
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import grpc from '@grpc/grpc-js'
import { alimZamani, yerelMetin } from '../src/is/zaman.js'
import { DozHatasi, hataCevir } from '../src/is/hatalar.js'
import { uyariAyarlari } from '../src/is/doz.js'
import { zamanlayiciOlustur } from '../src/is/zamanlayici.js'
import { yapilandirma } from '../src/veri/baglanti.js'
import { dinlemeAdresi, VARSAYILAN_HOST } from '../src/sunucu.js'

describe('zaman', () => {
  test('yerel biçim aynen, saniyesiz biçim tamamlanır, boş -> null', () => {
    assert.equal(alimZamani('2026-12-01T10:00:00'), '2026-12-01T10:00:00')
    assert.equal(alimZamani('2026-12-01T10:05'), '2026-12-01T10:05:00')
    assert.equal(alimZamani(''), null)
    assert.equal(alimZamani(undefined), null)
  })
  test('ofsetli zaman Europe/Istanbul (UTC+3) duvar saatine çevrilir', () => {
    assert.equal(alimZamani('2026-12-01T07:00:00Z'), '2026-12-01T10:00:00')
    assert.equal(alimZamani('2026-12-01T10:00:00+03:00'), '2026-12-01T10:00:00')
    assert.equal(alimZamani('2026-12-01T22:30:00.123Z'), '2026-12-02T01:30:00')
    assert.equal(yerelMetin(new Date('2026-07-01T00:00:00Z')), '2026-07-01T03:00:00')
  })
  test('geçersiz zamanlar reddedilir', () => {
    for (const z of ['2026-13-01T10:00', '2026-02-30T10:00', '2026-12-01T24:00', '2026-12-01 10:00', 'yarin', 42]) {
      assert.throws(() => alimZamani(z), { kod: 'GECERSIZ_ISTEK' }, String(z))
    }
  })
})

describe('hata eşleme', () => {
  test('SQL THROW numaraları gRPC koduna çevrilir, mesaj korunur', () => {
    const sql = (n, m) => Object.assign(new Error(m), { number: n })
    assert.equal(hataCevir(sql(50020, 'Doz bulunamadı.')).grpcKodu, grpc.status.NOT_FOUND)
    assert.equal(hataCevir(sql(50021, 'x')).grpcKodu, grpc.status.PERMISSION_DENIED)
    assert.equal(hataCevir(sql(50013, 'Yetersiz stok')).grpcKodu, grpc.status.FAILED_PRECONDITION)
    assert.equal(hataCevir(sql(50055, 'x')).grpcKodu, grpc.status.ABORTED)
    assert.equal(hataCevir(sql(50020, 'Doz bulunamadı.')).message, 'Doz bulunamadı.')
    // mssql RequestError: numara originalError.info.number içinde de olabilir
    const ic = Object.assign(new Error('x'), { originalError: { info: { number: 50051 } } })
    assert.equal(hataCevir(ic).kod, 'GECERSIZ_ISTEK')
  })
  test('bilinmeyen hata SUNUCU_HATASI olur ve ayrıntı sızdırmaz', () => {
    const h = hataCevir(Object.assign(new Error("Invalid column name 'X'"), { number: 207 }))
    assert.equal(h.kod, 'SUNUCU_HATASI')
    assert.equal(h.message, 'Beklenmeyen bir hata oluştu.')
    assert.throws(() => new DozHatasi('YOK_BOYLE', 'x'))
  })
})

describe('ayarlar', () => {
  test('varsayılanlar ve ortam değişkenleri', () => {
    assert.deepEqual(uyariAyarlari({}), { onceDakika: 5, toleransDakika: 30, uyariAraligiDakika: 15, maxUyari: 3 })
    assert.equal(uyariAyarlari({ DOZ_MAX_UYARI: '5' }).maxUyari, 5)
    assert.throws(() => uyariAyarlari({ DOZ_MAX_UYARI: '6' }), /DOZ_MAX_UYARI/)
    assert.throws(() => uyariAyarlari({ DOZ_TOLERANS_DK: 'abc' }), /DOZ_TOLERANS_DK/)
  })
})

describe('zamanlayıcı', () => {
  test('turlar üst üste binmez, hata zamanlayıcıyı durdurmaz', async () => {
    const loglar = []
    let bitir
    let sayac = 0
    const z = zamanlayiciOlustur({
      aralikMs: 0,
      log: (seviye, alanlar) => loglar.push({ seviye, ...alanlar }),
      tur: () => {
        sayac++
        if (sayac === 1) return new Promise((coz) => (bitir = () => coz({ hatirlatma: 1, uyari: 0, kacirilan: 0 })))
        throw new Error('Veritabanına bağlanılamadı.')
      },
    })
    const ilk = z.tik()
    assert.equal(await z.tik(), null) // ilk tur sürerken atlanır
    assert.ok(loglar.some((l) => l.olay === 'zamanlayici-tur-atlandi'))
    bitir()
    assert.deepEqual(await ilk, { hatirlatma: 1, uyari: 0, kacirilan: 0 })
    assert.equal(await z.tik(), null) // hata loglanır, fırlatılmaz
    assert.ok(loglar.some((l) => l.seviye === 'error' && l.olay === 'zamanlayici-hata'))
    assert.equal(z.baslat(), false) // aralikMs 0 -> kapalı
  })
  test('baslat/durdur', () => {
    const z = zamanlayiciOlustur({ aralikMs: 60000, tur: async () => null })
    assert.equal(z.baslat(), true)
    assert.equal(z.aktifMi, true)
    z.durdur()
    assert.equal(z.aktifMi, false)
  })
})

describe('bağlantı yapılandırması', () => {
  test('named instance, port ve eksik parola', () => {
    const y = yapilandirma({ MSSQL_SERVER: 'localhost\\MSSQLSERVER01', MSSQL_JDBC_USER: 'eilac_app', MSSQL_JDBC_PASSWORD: 'p' })
    assert.equal(y.server, 'localhost')
    assert.equal(y.options.instanceName, 'MSSQLSERVER01')
    const p = yapilandirma({ MSSQL_SERVER: 'localhost,1433', MSSQL_JDBC_USER: 'eilac_app', MSSQL_JDBC_PASSWORD: 'p', MSSQL_ENCRYPT: 'no' })
    assert.equal(p.port, 1433)
    assert.equal(p.options.encrypt, false)
    assert.throws(() => yapilandirma({}), { kod: 'VERITABANI_YOK' })
  })
})

describe('dinleme adresi', () => {
  test('varsayılan yalnız 127.0.0.1 (DOZ_HOST verilmezse)', () => {
    assert.equal(VARSAYILAN_HOST, '127.0.0.1')
    assert.equal(dinlemeAdresi(undefined), '127.0.0.1')
    assert.equal(dinlemeAdresi(''), '127.0.0.1')
    assert.equal(dinlemeAdresi('  '), '127.0.0.1')
    assert.equal(dinlemeAdresi('0.0.0.0'), '0.0.0.0')
  })
})
