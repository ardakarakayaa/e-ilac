// GS1 barkod / karekod çözümleme birim testleri.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { barkodNormalize, gs1Tarih, kodCoz, kontrolHanesiGecerliMi } from '../src/is/gs1.js'

const GS = String.fromCharCode(29)

test('kontrol hanesi (EAN-13, GTIN-14, EAN-8)', () => {
  assert.equal(kontrolHanesiGecerliMi('4006381333931'), true)
  assert.equal(kontrolHanesiGecerliMi('4006381333932'), false)
  assert.equal(kontrolHanesiGecerliMi('04006381333931'), true)
  assert.equal(kontrolHanesiGecerliMi('96385074'), true)
  assert.equal(kontrolHanesiGecerliMi('12345'), false)
})

test('GTIN-14 ve UPC-A normalizasyonu', () => {
  assert.equal(barkodNormalize('08699514010103'), '8699514010103')
  assert.equal(barkodNormalize('036000291452'), '0036000291452')
  assert.equal(barkodNormalize('8699514010103'), '8699514010103')
})

test('GS1 tarih: 00 gün ayın son günü, geçersiz ay null', () => {
  assert.equal(gs1Tarih('280131'), '2028-01-31')
  assert.equal(gs1Tarih('270200'), '2027-02-28')
  assert.equal(gs1Tarih('281300'), null)
  assert.equal(gs1Tarih('270231'), null)
})

test('düz barkod', () => {
  const r = kodCoz(' 8699514010103\n')
  assert.equal(r.tur, 'BARKOD')
  assert.equal(r.barkod, '8699514010103')
})

test('karekod: GS ayraçlı ham metin ve ]d2 öneki', () => {
  const r = kodCoz(`]d2010869951401010321ABC123XYZ${GS}17280131${GS}10LOT42`)
  assert.deepEqual(r, {
    tur: 'KAREKOD',
    gtin: '08699514010103',
    barkod: '8699514010103',
    kontrolHanesiGecerli: kontrolHanesiGecerliMi('08699514010103'),
    seriNo: 'ABC123XYZ',
    sonKullanmaTarihi: '2028-01-31',
    partiNo: 'LOT42',
  })
})

test('karekod: sabit alan (17) değişkenden önce, GS yalnız değişkenden sonra', () => {
  const r = kodCoz(`010869951401010317270200102409A${GS}21SN0001`)
  assert.equal(r.sonKullanmaTarihi, '2027-02-28')
  assert.equal(r.partiNo, '2409A')
  assert.equal(r.seriNo, 'SN0001')
})

test('karekod: parantezli gösterim', () => {
  const r = kodCoz('(01)08699514010103(21)XYZ987(17)290630(10)P-77')
  assert.equal(r.seriNo, 'XYZ987')
  assert.equal(r.sonKullanmaTarihi, '2029-06-30')
  assert.equal(r.partiNo, 'P-77')
})

test('karekod: ayraçsız çıktıda seri no sezgisel ayrılır', () => {
  const r = kodCoz('010869951401010321QWE12317281231' + '10LOT9')
  assert.equal(r.seriNo, 'QWE123')
  assert.equal(r.sonKullanmaTarihi, '2028-12-31')
  assert.equal(r.partiNo, 'LOT9')
})

test('tanınmayan içerik null', () => {
  assert.equal(kodCoz('https://ornek.com'), null)
  assert.equal(kodCoz('99ABC'), null)
  assert.equal(kodCoz(''), null)
  assert.equal(kodCoz(null), null)
})
