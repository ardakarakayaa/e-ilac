// Yakın servisi REST uçları: gerçek HTTP sunucusu + sahte depo (veritabanı gerektirmez, CI'da çalışır).
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { sunucuOlustur } from '../src/sunucu.js'
import { sahteDepoOlustur } from './sahte-depo.js'
import { baslat } from './yardimci.js'

const ADMIN = [1, 'ADMIN']
const AYSE = [2, 'HASTA']
const MEHMET = [3, 'YAKIN']
const DR_CAN = [4, 'DOKTOR']
const ELIF = [5, 'HASTA']

describe('Yakın servisi', () => {
  let depo
  let s
  before(async () => {
    depo = sahteDepoOlustur()
    s = await baslat(sunucuOlustur, depo)
  })
  after(() => s.kapat())

  test('GET /saglik herkese açık', async () => {
    const r = await s.iste('GET', '/saglik')
    assert.equal(r.durum, 200)
    assert.equal(r.govde.servis, 'YakinServisi')
    assert.equal(r.govde.veritabani, 'hazir')
  })

  test('kimlik başlığı yoksa 401 KIMLIK_YOK', async () => {
    const r = await s.iste('GET', '/hastalarim')
    assert.equal(r.durum, 401)
    assert.equal(r.govde.kod, 'KIMLIK_YOK')
    assert.ok(r.govde.requestId)
  })

  test('hastalarim: ADMIN kayıtlı hastaları seçebilir', async () => {
    const r = await s.iste('GET', '/hastalarim', { kullanici: ADMIN })
    assert.equal(r.durum, 200)
    assert.ok(r.govde.hastalar.length >= 3)
    assert.ok(r.govde.hastalar.every((h) => h.taraf === 'ADMIN' || h.taraf === 'HASTA'))
    assert.ok(r.govde.hastalar.some((h) => h.adSoyad === 'Ayşe Yılmaz'))
  })

  test('hastalarim: Mehmet annesi Ayşe’yi bugünkü içti/içmedi özetiyle görür', async () => {
    const r = await s.iste('GET', '/hastalarim', { kullanici: MEHMET })
    assert.equal(r.durum, 200)
    assert.equal(r.govde.hastalar.length, 2)
    assert.equal(r.govde.hastalar[0].adSoyad, 'Mehmet Yılmaz')
    assert.equal(r.govde.hastalar[0].taraf, 'HASTA')
    const h = r.govde.hastalar.find((x) => x.adSoyad === 'Ayşe Yılmaz')
    assert.equal(h.taraf, 'YAKIN')
    assert.deepEqual(h.benimYetkilerim, { dozOnay: 'EVET', ilacEkler: true, yakinYonetir: false })
    assert.equal(h.bugun.toplam, 4)
    assert.equal(h.bugun.icti, 1)
    assert.equal(h.bugun.icmedi, 1)
    assert.equal(h.bugun.geciken, 1)
    assert.equal(h.bugun.metin, 'Bugün 4 dozdan 1 tanesi içildi, 1 doz gecikti, 1 doz kaçırıldı, 1 doz bekliyor.')
    assert.equal(h.bugunDozlari, undefined)
  })

  test('durum: doz etiketleri, kimin işaretlediği, uyarılar ve onay hakkı', async () => {
    const r = await s.iste('GET', '/hasta/1/durum?gun=3', { kullanici: MEHMET })
    assert.equal(r.durum, 200)
    const etiketler = Object.fromEntries(r.govde.dozlar.map((d) => [d.dozId, d.etiket.kod]))
    assert.deepEqual(etiketler, { 101: 'ICTI', 102: 'GECIKTI', 103: 'ICMEDI', 104: 'BEKLIYOR' })
    const icti = r.govde.dozlar.find((d) => d.dozId === 101)
    assert.deepEqual(icti.isaretleyen, { kullaniciId: 2, adSoyad: 'Ayşe Yılmaz', kendisiMi: true })
    assert.equal(r.govde.dozlar.find((d) => d.dozId === 102).onaylayabilirMi, true)
    assert.deepEqual(r.govde.uyarilar.map((u) => u.kod), ['DOZ_KACIRILDI', 'DOZ_GECIKTI'])
    assert.match(r.govde.uyarilar[1].mesaj, /45 dakikadır bekliyor\. İçtiyse işaretleyebilirsiniz\./)
    assert.equal(depo.cagrilar.at(-1).gun, 3)
  })

  test('durum: ilgisiz kullanıcı 403, olmayan hasta 404, gün sınırı 400', async () => {
    assert.equal((await s.iste('GET', '/hasta/1/durum', { kullanici: ELIF })).govde.kod, 'YETKI_YOK')
    assert.equal((await s.iste('GET', '/hasta/1/durum', { kullanici: DR_CAN })).durum, 403)
    assert.equal((await s.iste('GET', '/hasta/99/durum', { kullanici: ADMIN })).govde.kod, 'HASTA_BULUNAMADI')
    assert.equal((await s.iste('GET', '/hasta/1/durum?gun=31', { kullanici: AYSE })).durum, 400)
    assert.equal((await s.iste('GET', '/hasta/abc/durum', { kullanici: AYSE })).durum, 400)
  })

  test('yakın matrisi: yönetemeyen yakın başkalarının e-postasını maskeli görür', async () => {
    const r = await s.iste('GET', '/hasta/1/yakinlar', { kullanici: MEHMET })
    assert.equal(r.durum, 200)
    assert.equal(r.govde.onayModu, 'ORTAK')
    const hasta = r.govde.matris.find((m) => m.taraf === 'HASTA')
    const ben = r.govde.matris.find((m) => m.benMiyim)
    assert.equal(hasta.eposta, 'a***@eilac.local')
    assert.equal(ben.eposta, 'mehmet@eilac.local')
    assert.equal(ben.dozOnay, 'EVET')
    const ayse = await s.iste('GET', '/hasta/1/yakinlar', { kullanici: AYSE })
    assert.equal(ayse.govde.matris.find((m) => m.kullaniciId === 3).eposta, 'mehmet@eilac.local')
  })

  test('yaşlı kendi yakınını ekler; yetkisiz yakın ekleyemez; mükerrer 409', async () => {
    const yetkisiz = await s.iste('POST', '/hasta/1/yakinlar', { kullanici: MEHMET, govde: { eposta: 'elif@eilac.local', iliski: 'BAKICI' } })
    assert.equal(yetkisiz.durum, 403)

    const r = await s.iste('POST', '/hasta/1/yakinlar', {
      kullanici: AYSE,
      govde: { eposta: 'Elif@Eilac.local', iliski: 'bakici', onayYetkisi: true },
    })
    assert.equal(r.durum, 201)
    assert.ok(r.govde.hastaYakinId)
    const eklenen = depo.yakinlar.find((y) => y.hastaId === 1 && y.kullaniciId === 5)
    assert.deepEqual([eklenen.iliski, eklenen.onay, eklenen.ilac, eklenen.bildirim], ['BAKICI', true, false, true])

    const tekrar = await s.iste('POST', '/hasta/1/yakinlar', { kullanici: AYSE, govde: { eposta: 'elif@eilac.local', iliski: 'DIGER' } })
    assert.equal(tekrar.durum, 409)
    assert.equal(tekrar.govde.kod, 'ZATEN_YAKIN')

    const yok = await s.iste('POST', '/hasta/1/yakinlar', { kullanici: AYSE, govde: { eposta: 'yok@eilac.local', iliski: 'DIGER' } })
    assert.equal(yok.durum, 404)
    assert.equal(yok.govde.kod, 'KULLANICI_BULUNAMADI')

    const kendi = await s.iste('POST', '/hasta/1/yakinlar', { kullanici: AYSE, govde: { eposta: 'ayse@eilac.local', iliski: 'DIGER' } })
    assert.equal(kendi.durum, 409)
  })

  test('girdi denetimi: ilişki, eposta ve mantıksal alanlar', async () => {
    const r1 = await s.iste('POST', '/hasta/1/yakinlar', { kullanici: AYSE, govde: { eposta: 'x@y.z', iliski: 'KOMSU' } })
    assert.equal(r1.durum, 400)
    const r2 = await s.iste('POST', '/hasta/1/yakinlar', { kullanici: AYSE, govde: { eposta: 'gecersiz', iliski: 'DIGER' } })
    assert.equal(r2.durum, 400)
    const r3 = await s.iste('POST', '/hasta/1/yakinlar', { kullanici: AYSE, govde: { eposta: 'x@y.z', iliski: 'DIGER', onayYetkisi: 'evet' } })
    assert.equal(r3.durum, 400)
    const r4 = await s.iste('PATCH', '/hasta/1/yakinlar/3', { kullanici: AYSE, govde: {} })
    assert.equal(r4.durum, 400)
    const r5 = await s.iste('POST', '/hasta/1/yakinlar', { kullanici: AYSE, govde: '{bozuk' })
    assert.equal(r5.durum, 400)
  })

  test('yetki güncelle (PATCH) ve onay modu (PUT)', async () => {
    const r = await s.iste('PATCH', '/hasta/1/yakinlar/3', { kullanici: AYSE, govde: { bildirimAlir: false } })
    assert.equal(r.durum, 200)
    assert.equal(depo.yakinlar.find((y) => y.hastaId === 1 && y.kullaniciId === 3).bildirim, false)

    const mod = await s.iste('PUT', '/hasta/1/onay-modu', { kullanici: AYSE, govde: { onayModu: 'kritikte_yakin' } })
    assert.equal(mod.durum, 200)
    assert.equal(mod.govde.onayModu, 'KRITIKTE_YAKIN')
    const matris = await s.iste('GET', '/hasta/1/yakinlar', { kullanici: AYSE })
    assert.equal(matris.govde.matris.find((m) => m.kullaniciId === 3).dozOnay, 'GECIKMEDE')

    const yakinDegistiremez = await s.iste('PUT', '/hasta/1/onay-modu', { kullanici: MEHMET, govde: { onayModu: 'HASTA' } })
    assert.equal(yakinDegistiremez.durum, 403)
    await s.iste('PUT', '/hasta/1/onay-modu', { kullanici: AYSE, govde: { onayModu: 'ORTAK' } })
  })

  test('hesabı olmayan çocuk: yalnız YAKIN modu, son veli çıkarılamaz, veli yakın ekler', async () => {
    const mod = await s.iste('PUT', '/hasta/3/onay-modu', { kullanici: ELIF, govde: { onayModu: 'ORTAK' } })
    assert.equal(mod.durum, 409)
    assert.equal(mod.govde.kod, 'KURAL_IHLALI')

    const cikar = await s.iste('DELETE', '/hasta/3/yakinlar/5', { kullanici: ELIF })
    assert.equal(cikar.durum, 409)
    assert.ok(depo.yakinlar.some((y) => y.hastaId === 3 && y.kullaniciId === 5))

    const yetkiBirak = await s.iste('PATCH', '/hasta/3/yakinlar/5', { kullanici: ELIF, govde: { yakinYonetimYetkisi: false } })
    assert.equal(yetkiBirak.durum, 409)
    assert.equal(depo.yakinlar.find((y) => y.hastaId === 3 && y.kullaniciId === 5).yonetim, true)

    const ekle = await s.iste('POST', '/hasta/3/yakinlar', { kullanici: ELIF, govde: { eposta: 'mehmet@eilac.local', iliski: 'DIGER', bildirimAlir: false } })
    assert.equal(ekle.durum, 201)
  })

  test('yakın kendini listeden çıkarabilir (DELETE)', async () => {
    const r = await s.iste('DELETE', '/hasta/3/yakinlar/3', { kullanici: MEHMET })
    assert.equal(r.durum, 200)
    assert.equal(r.govde.mesaj, 'Yakın listesinden ayrıldınız.')
    assert.equal(depo.yakinlar.some((y) => y.hastaId === 3 && y.kullaniciId === 3), false)
  })

  test('ilaç ekle: yetkili yakın barkodla ekler, saatler sıralanır, doz planı döner', async () => {
    const r = await s.iste('POST', '/hasta/1/ilaclar', {
      kullanici: MEHMET,
      govde: { barkod: '08699514010103', gunlukDozSayisi: 2, saatler: ['21:00', '09:00'], baslangicTarihi: '2026-12-21', bitisTarihi: '2026-12-27', toplamAdet: 20 },
    })
    assert.equal(r.durum, 201)
    assert.equal(r.govde.eklenenDoz, 14)
    assert.match(r.govde.mesaj, /günde 2 kez \(09:00, 21:00\)/)
    const c = depo.cagrilar.at(-1)
    assert.equal(c.ilacId, 4)
    assert.deepEqual(c.saatler, ['09:00', '21:00'])
    assert.equal(c.dozMiktari, 1)
    assert.equal(c.kritikStokAdet, 5)

    const liste = await s.iste('GET', '/hasta/1/ilaclar', { kullanici: AYSE })
    assert.equal(liste.govde.ilaclar[0].ekleyen.kaynak, 'YAKIN')
  })

  test('ilaç ekle: yetkisiz, bilinmeyen barkod ve hatalı saatler', async () => {
    const temel = { ilacId: 4, gunlukDozSayisi: 1, saatler: ['09:00'], bitisTarihi: '2026-12-25', toplamAdet: 10 }
    assert.equal((await s.iste('POST', '/hasta/1/ilaclar', { kullanici: DR_CAN, govde: temel })).durum, 403)
    const yok = await s.iste('POST', '/hasta/1/ilaclar', { kullanici: AYSE, govde: { ...temel, ilacId: undefined, barkod: '8690000000000' } })
    assert.equal(yok.govde.kod, 'ILAC_BULUNAMADI')
    const saat = await s.iste('POST', '/hasta/1/ilaclar', { kullanici: AYSE, govde: { ...temel, gunlukDozSayisi: 2 } })
    assert.equal(saat.durum, 400)
    const bicim = await s.iste('POST', '/hasta/1/ilaclar', { kullanici: AYSE, govde: { ...temel, saatler: ['9:00'] } })
    assert.equal(bicim.durum, 400)
    const tarihler = await s.iste('POST', '/hasta/1/ilaclar', { kullanici: AYSE, govde: { ...temel, bitisTarihi: '2026-12-01' } })
    assert.equal(tarihler.durum, 400)
    const hicbiri = await s.iste('POST', '/hasta/1/ilaclar', { kullanici: AYSE, govde: { gunlukDozSayisi: 1, saatler: ['09:00'] } })
    assert.match(hicbiri.govde.mesaj, /ilacId veya barkod/)
  })

  test('ilaç kaldır: yetkili siler, yetkisiz 403, yoksa 404', async () => {
    const ekle = await s.iste('POST', '/hasta/1/ilaclar', {
      kullanici: AYSE,
      govde: { ilacId: 4, gunlukDozSayisi: 1, saatler: ['09:00'], baslangicTarihi: '2026-12-21', bitisTarihi: '2026-12-25', toplamAdet: 10 },
    })
    assert.equal(ekle.durum, 201)
    const id = ekle.govde.receteKalemId
    assert.equal((await s.iste('DELETE', `/hasta/1/ilaclar/${id}`, { kullanici: DR_CAN })).durum, 403)
    const sil = await s.iste('DELETE', `/hasta/1/ilaclar/${id}`, { kullanici: AYSE })
    assert.equal(sil.durum, 200)
    assert.match(sil.govde.mesaj, /kaldırıldı/)
    const liste = await s.iste('GET', '/hasta/1/ilaclar', { kullanici: AYSE })
    assert.equal(liste.govde.ilaclar.some((i) => i.receteKalemId === id), false)
    assert.equal((await s.iste('DELETE', `/hasta/1/ilaclar/${id}`, { kullanici: AYSE })).durum, 404)
  })

  test('bilinmeyen uç 404, yanlış metot 405 + Allow', async () => {
    assert.equal((await s.iste('GET', '/yok', { kullanici: AYSE })).durum, 404)
    const r = await s.iste('DELETE', '/hasta/1/yakinlar', { kullanici: AYSE })
    assert.equal(r.durum, 405)
    assert.equal(r.basliklar.get('allow'), 'GET, POST')
  })

  test('korelasyon kimliği korunur ve loglanır', async () => {
    const r = await s.iste('GET', '/hastalarim', { kullanici: AYSE, basliklar: { 'X-Correlation-Id': 'test-123' } })
    assert.equal(r.basliklar.get('x-correlation-id'), 'test-123')
    assert.ok(s.loglar.some((l) => l.korelasyonId === 'test-123' && l.durum === 200))
  })
})
