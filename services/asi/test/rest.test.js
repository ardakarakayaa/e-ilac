// Aşı servisi REST uçları: gerçek HTTP sunucusu + sahte depo (veritabanı gerektirmez, CI'da çalışır).
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { sunucuOlustur } from '../src/sunucu.js'
import { sahteDepoOlustur } from './sahte-depo.js'
import { baslat } from './yardimci.js'

const ADMIN = [1, 'ADMIN']
const AYSE = [2, 'HASTA']
const MEHMET = [3, 'YAKIN']
const ELIF = [5, 'HASTA']

describe('Aşı servisi', () => {
  let depo
  let s
  before(async () => {
    depo = sahteDepoOlustur({ bugun: '2026-12-21' })
    s = await baslat(sunucuOlustur, depo)
  })
  after(() => s.kapat())

  test('GET /takvim kimlik istemez, 2026 takvimini ve erişkin önerilerini döner', async () => {
    const r = await s.iste('GET', '/takvim')
    assert.equal(r.durum, 200)
    assert.equal(r.govde.surum, '2026')
    assert.equal(r.govde.guncellemeTarihi, '2026-09-01')
    assert.equal(r.govde.tablo.length, 20)
    const kkk = r.govde.asilar.find((a) => a.kod === 'KKK')
    assert.deepEqual(kkk.dozlar.map((d) => [d.etiket, d.ay]), [['EK DOZ', 9], ['I', 12], ['II', 48]])
    assert.deepEqual(r.govde.eriskin.yas65VeUzeri, ['Pnömokok', 'Grip'])
  })

  test('kimlik başlığı yoksa korumalı uçlar 401', async () => {
    assert.equal((await s.iste('GET', '/cocuklarim')).govde.kod, 'KIMLIK_YOK')
  })

  test('cocuklarim: Elif oğlu Deniz’i aşı özetiyle görür; kendisi (32) listede yok', async () => {
    const r = await s.iste('GET', '/cocuklarim', { kullanici: ELIF })
    assert.equal(r.durum, 200)
    assert.equal(r.govde.cocuklar.length, 1)
    const c = r.govde.cocuklar[0]
    assert.equal(c.adSoyad, 'Deniz Demir')
    assert.equal(c.iliski, 'EBEVEYN')
    assert.equal(c.isaretleyebilir, true)
    assert.equal(c.ozet.toplam, 20)
    assert.equal(c.ozet.yapildi, 11)
    assert.equal(c.ozet.geciken, 1)
    assert.equal(c.ozet.vadesiGelenTamamlanmaYuzdesi, 91.7)
    assert.equal(c.ozet.siradaki.asiAd, 'Suçiçeği')
    assert.equal(c.ozet.metin, 'Deniz Demir: 20 aşıdan 11 tanesi yapıldı; 1 aşı gecikmede (Suçiçeği I).')
    assert.equal(c.uyarilar[0].kod, 'ASI_GECIKTI')
    assert.match(c.uyarilar[0].mesaj, /Suçiçeği \(I\): 61 gündür gecikmede \(planlanan 21\.10\.2026\)\. Aile sağlığı merkezinize başvurun\./)
  })

  test('hasta: takvim dönemlere göre gruplanır (Doğum ... 13 yaş)', async () => {
    const r = await s.iste('GET', '/hasta/3', { kullanici: ELIF })
    assert.equal(r.durum, 200)
    assert.equal(r.govde.tur, 'COCUK')
    assert.equal(r.govde.yeniPlanlanan, 0)
    const donemler = r.govde.donemler.map((d) => d.donem)
    assert.deepEqual(donemler, ['Doğum', '2. ay sonu', '4. ay sonu', '6. ay sonu', '9. ay sonu', '12. ay sonu', '18. ay sonu', '24. ay sonu', '48. ay', '13 yaş'])
    const dokuz = r.govde.donemler.find((d) => d.ay === 9).asilar
    assert.deepEqual(dokuz.map((a) => [a.kod, a.dozEtiketi, a.takipDurumu]), [['KKK', 'EK DOZ', 'YAPILDI']])
    const onSekiz = r.govde.donemler.find((d) => d.ay === 18).asilar.map((a) => a.kod)
    assert.deepEqual(onSekiz.sort(), ['DABT-IPA-HIB-HEPB', 'HEPA', 'OPA'])
    assert.match(r.govde.donemler.find((d) => d.ay === 156).asilar[0].metin, /Erişkin Tetanoz-Difteri \(Td\) \(RAPEL\): 21\.10\.2038\./)
  })

  test('hasta: 18 yaş üstünde (Ayşe, 74) erişkin ve 65+ önerileri döner', async () => {
    const r = await s.iste('GET', '/hasta/1', { kullanici: MEHMET })
    assert.equal(r.durum, 200)
    assert.equal(r.govde.tur, 'ERISKIN')
    assert.deepEqual(r.govde.oneriler.yas65VeUzeri, ['Pnömokok', 'Grip'])
    const elif = await s.iste('GET', '/hasta/2', { kullanici: ELIF })
    assert.equal(elif.govde.oneriler.yas65VeUzeri, undefined)
  })

  test('hasta: erişimi olmayan 403, olmayan 404', async () => {
    assert.equal((await s.iste('GET', '/hasta/3', { kullanici: MEHMET })).durum, 403)
    assert.equal((await s.iste('GET', '/hasta/42', { kullanici: ADMIN })).govde.kod, 'HASTA_BULUNAMADI')
  })

  test('veli gecikmiş aşıyı yapıldı işaretler, sonra geri alır', async () => {
    const id = depo.kayitlar.find((k) => k.hastaId === 3 && k.durum === 'GECIKTI').asiKaydiId
    const r = await s.iste('POST', `/hasta/3/asi/${id}/uygulandi`, { kullanici: ELIF, govde: { uygulananTarih: '2026-12-20', kurum: ' Kadıköy ASM ' } })
    assert.equal(r.durum, 200)
    assert.equal(r.govde.durum, 'UYGULANDI')
    assert.equal(depo.cagrilar.at(-1).kurum, 'Kadıköy ASM')
    const ozet = (await s.iste('GET', '/hasta/3', { kullanici: ELIF })).govde.ozet
    assert.equal(ozet.geciken, 0)
    assert.equal(ozet.yapildi, 12)
    assert.equal(ozet.siradaki.planlananTarih, '2027-04-21')

    const tekrar = await s.iste('POST', `/hasta/3/asi/${id}/uygulandi`, { kullanici: ELIF, govde: { uygulananTarih: '2026-12-20' } })
    assert.equal(tekrar.durum, 409)

    const geri = await s.iste('POST', `/hasta/3/asi/${id}/geri-al`, { kullanici: ELIF })
    assert.equal(geri.govde.durum, 'GECIKTI')
  })

  test('işaretleme kuralları: ileri tarih, yetkisiz, başka hastanın kaydı, hatalı tarih', async () => {
    const id = depo.kayitlar.find((k) => k.hastaId === 3 && k.durum === 'GECIKTI').asiKaydiId
    const ileri = await s.iste('POST', `/hasta/3/asi/${id}/uygulandi`, { kullanici: ELIF, govde: { uygulananTarih: '2026-12-22' } })
    assert.equal(ileri.durum, 400)
    const yetkisiz = await s.iste('POST', `/hasta/3/asi/${id}/uygulandi`, { kullanici: AYSE, govde: { uygulananTarih: '2026-12-20' } })
    assert.equal(yetkisiz.durum, 403)
    const baskasi = await s.iste('POST', `/hasta/1/asi/${id}/uygulandi`, { kullanici: AYSE, govde: { uygulananTarih: '2026-12-20' } })
    assert.equal(baskasi.govde.kod, 'ASI_BULUNAMADI')
    const bicim = await s.iste('POST', `/hasta/3/asi/${id}/uygulandi`, { kullanici: ELIF, govde: { uygulananTarih: '20.12.2026' } })
    assert.equal(bicim.durum, 400)
  })

  test('yönetim: bildirim üretimi yalnız ADMIN', async () => {
    assert.equal((await s.iste('POST', '/yonetim/bildirim-uret', { kullanici: ELIF })).durum, 403)
    const r = await s.iste('POST', '/yonetim/bildirim-uret', { kullanici: ADMIN })
    assert.equal(r.durum, 200)
    assert.equal(r.govde.bildirimSayisi, 2)
  })
})
