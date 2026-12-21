// Takip servisi REST uçları: gerçek HTTP sunucusu + sahte depo (veritabanı gerektirmez, CI'da çalışır).
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { sunucuOlustur } from '../src/sunucu.js'
import { sahteDepoOlustur } from './sahte-depo.js'

function baslat(depo) {
  const loglar = []
  const { sunucu } = sunucuOlustur({ depo, log: (seviye, alanlar) => loglar.push({ seviye, ...alanlar }) })
  return new Promise((coz) => {
    sunucu.listen(0, '127.0.0.1', () => {
      const taban = `http://127.0.0.1:${sunucu.address().port}`
      // kullanici: [id, rol] -> gateway'in eklediği kimlik başlıkları
      const iste = async (metot, yol, { kullanici, govde, basliklar = {} } = {}) => {
        const h = { ...basliklar }
        if (kullanici) {
          h['X-Kullanici-Id'] = String(kullanici[0])
          h['X-Kullanici-Rol'] = kullanici[1]
        }
        if (govde !== undefined) h['Content-Type'] = 'application/json'
        const res = await fetch(taban + yol, { method: metot, headers: h, body: govde === undefined ? undefined : typeof govde === 'string' ? govde : JSON.stringify(govde) })
        return { durum: res.status, govde: await res.json(), basliklar: res.headers }
      }
      coz({ iste, loglar, kapat: () => new Promise((k) => sunucu.close(k)) })
    })
  })
}

const AYSE = [2, 'HASTA']
const MEHMET = [3, 'YAKIN']
const DR_CAN = [4, 'DOKTOR']
const ELIF = [5, 'HASTA']
const ADMIN = [1, 'ADMIN']

describe('Takip servisi', () => {
  let depo
  let s
  before(async () => {
    depo = sahteDepoOlustur({ bugun: '2026-12-01' })
    s = await baslat(depo)
  })
  after(() => s.kapat())

  test('GET /saglik herkese açık, veritabanı durumunu gösterir', async () => {
    const r = await s.iste('GET', '/saglik')
    assert.equal(r.durum, 200)
    assert.equal(r.govde.durum, 'hazir')
    assert.equal(r.govde.veritabani, 'hazir')
  })

  test('kimlik başlığı yoksa 401', async () => {
    const r = await s.iste('GET', '/hasta/1/raporlu-ilaclar')
    assert.equal(r.durum, 401)
    assert.equal(r.govde.kod, 'KIMLIK_YOK')
    assert.ok(r.govde.requestId)
  })

  test('raporlu ilaçlar: reçete bazında gruplanır, durumlar ve uyarılar döner', async () => {
    const r = await s.iste('GET', '/hasta/1/raporlu-ilaclar', { kullanici: AYSE })
    assert.equal(r.durum, 200)
    const { raporlar, ozet, bugun } = r.govde
    assert.equal(bugun, '2026-12-01')
    assert.equal(raporlar.length, 1)
    const rapor = raporlar[0]
    assert.equal(rapor.raporKalanGun, 10)
    assert.equal(rapor.raporDurumu, 'YENILEME_YAKLASIYOR')
    assert.equal(rapor.kontrolDurumu, 'YAKLASIYOR')
    assert.deepEqual(rapor.doktor, { doktorId: 1, adSoyad: 'Can Öztürk', brans: 'İç Hastalıkları', kurum: 'Kadıköy Devlet Hastanesi' })
    assert.equal(rapor.ilaclar.length, 2)
    const glifor = rapor.ilaclar.find((i) => i.ilacAd.startsWith('Glifor'))
    const delix = rapor.ilaclar.find((i) => i.ilacAd.startsWith('Delix'))
    assert.equal(glifor.stokDurumu, 'KRITIK')
    assert.equal(delix.stokDurumu, 'RAPOR_BITMEDEN_BITECEK')
    assert.equal(delix.yeterlilikGun, 8)
    assert.equal(delix.tahminiBitisTarihi, '2026-12-09')
    const kodlar = rapor.uyarilar.map((u) => u.kod)
    assert.deepEqual(kodlar, ['RAPOR_YENILEME_YAKLASIYOR', 'STOK_KRITIK', 'RAPOR_BITMEDEN_BITECEK', 'KONTROL_YAKLASIYOR'])
    assert.match(rapor.uyarilar[0].mesaj, /10 gün kaldı \(bitiş 11\.12\.2026\)/)
    assert.deepEqual(ozet, { raporSayisi: 1, yenilemeGereken: 1, kontrolYaklasanVeyaGecen: 1, stokUyarisi: 1 })
  })

  test('raporlu ilaçlar erişimi: yakın ve doktor görür, ilgisiz 403, olmayan hasta (ADMIN) 404, geçersiz id 400', async () => {
    assert.equal((await s.iste('GET', '/hasta/1/raporlu-ilaclar', { kullanici: MEHMET })).durum, 200)
    assert.equal((await s.iste('GET', '/hasta/1/raporlu-ilaclar', { kullanici: DR_CAN })).durum, 200)
    const yasak = await s.iste('GET', '/hasta/1/raporlu-ilaclar', { kullanici: ELIF })
    assert.equal(yasak.durum, 403)
    assert.equal(yasak.govde.kod, 'YETKI_YOK')
    assert.equal((await s.iste('GET', '/hasta/999/raporlu-ilaclar', { kullanici: ADMIN })).durum, 404)
    // Önce varlık kontrolü: olmayan hasta ADMIN olmayana da 404
    const yok = await s.iste('GET', '/hasta/999/raporlu-ilaclar', { kullanici: ELIF })
    assert.equal(yok.durum, 404)
    assert.equal(yok.govde.kod, 'HASTA_BULUNAMADI')
    assert.equal((await s.iste('GET', '/hasta/abc/raporlu-ilaclar', { kullanici: ADMIN })).durum, 400)
  })

  test('raporsuz hasta boş liste döner', async () => {
    const r = await s.iste('GET', '/hasta/3/raporlu-ilaclar', { kullanici: ELIF })
    assert.equal(r.durum, 200)
    assert.deepEqual(r.govde.raporlar, [])
    assert.equal(r.govde.ozet.raporSayisi, 0)
    assert.equal(r.govde.bugun, '2026-12-01') // raporlu ilaç yokken de dolu
  })

  test('PUT /recete/{id}/kontrol: hasta randevu girebilir; tarih ve yetki denetlenir', async () => {
    const r = await s.iste('PUT', '/recete/1/kontrol', { kullanici: AYSE, govde: { kontrolTarihi: '2026-12-20' } })
    assert.equal(r.durum, 200)
    assert.deepEqual(r.govde, { receteId: 1, kontrolTarihi: '2026-12-20' })
    assert.equal((await s.iste('PUT', '/recete/1/kontrol', { kullanici: ELIF, govde: { kontrolTarihi: '2026-12-20' } })).durum, 403)
    const gecmis = await s.iste('PUT', '/recete/1/kontrol', { kullanici: AYSE, govde: { kontrolTarihi: '2026-11-20' } })
    assert.equal(gecmis.durum, 400)
    assert.match(gecmis.govde.mesaj, /bugün ile 1 yıl/)
    assert.equal((await s.iste('PUT', '/recete/1/kontrol', { kullanici: AYSE, govde: { kontrolTarihi: '2026-02-30' } })).durum, 400)
    assert.equal((await s.iste('PUT', '/recete/1/kontrol', { kullanici: AYSE, govde: '{bozuk' })).durum, 400)
    assert.equal((await s.iste('PUT', '/recete/77/kontrol', { kullanici: AYSE, govde: { kontrolTarihi: '2026-12-20' } })).durum, 404)
  })

  test('POST /recete/{id}/rapor-uzat: yalnız doktor; raporsuz reçete 409', async () => {
    const hasta = await s.iste('POST', '/recete/1/rapor-uzat', { kullanici: AYSE, govde: { yeniBitis: '2027-01-10' } })
    assert.equal(hasta.durum, 403)
    const r = await s.iste('POST', '/recete/1/rapor-uzat', { kullanici: DR_CAN, govde: { yeniBitis: '2027-01-10', kontrolTarihi: '2026-12-28' } })
    assert.equal(r.durum, 200)
    assert.deepEqual(r.govde, { receteId: 1, raporBitis: '2027-01-10', kontrolTarihi: '2026-12-28', eklenenDozSayisi: 90 })
    assert.equal((await s.iste('POST', '/recete/2/rapor-uzat', { kullanici: DR_CAN, govde: { yeniBitis: '2027-01-10' } })).durum, 409)
    assert.equal((await s.iste('POST', '/recete/1/rapor-uzat', { kullanici: DR_CAN, govde: {} })).durum, 400)
  })

  test('GET /doktor/hastalar: yalnız DOKTOR; öncelik rozeti eklenir', async () => {
    assert.equal((await s.iste('GET', '/doktor/hastalar', { kullanici: AYSE })).durum, 403)
    const r = await s.iste('GET', '/doktor/hastalar', { kullanici: DR_CAN })
    assert.equal(r.durum, 200)
    assert.equal(r.govde.hastalar.length, 1)
    assert.equal(r.govde.hastalar[0].hastaAdSoyad, 'Ayşe Yılmaz')
    assert.equal(r.govde.hastalar[0].oncelik, 'YUKSEK') // kritik stok var
  })

  test('bildirimler: yalnız kendi bildirimleri, okunmamışlar önce; okundu işaretleme', async () => {
    const r = await s.iste('GET', '/bildirimler', { kullanici: AYSE })
    assert.equal(r.durum, 200)
    assert.equal(r.govde.okunmamisSayisi, 1)
    assert.deepEqual(r.govde.bildirimler.map((b) => b.bildirimId), ['11', '12'])
    const okunmamis = await s.iste('GET', '/bildirimler?yalnizOkunmamis=true&limit=10', { kullanici: AYSE })
    assert.deepEqual(okunmamis.govde.bildirimler.map((b) => b.bildirimId), ['11'])
    assert.equal((await s.iste('GET', '/bildirimler?limit=500', { kullanici: AYSE })).durum, 400)

    // Başkasının bildirimi 404 (varlığı sızdırılmaz)
    assert.equal((await s.iste('POST', '/bildirimler/13/okundu', { kullanici: AYSE })).durum, 404)
    const tek = await s.iste('POST', '/bildirimler/11/okundu', { kullanici: AYSE })
    assert.deepEqual(tek.govde, { guncellenen: 1 })
    const tumu = await s.iste('POST', '/bildirimler/okundu', { kullanici: MEHMET })
    assert.deepEqual(tumu.govde, { guncellenen: 1 })
  })

  test('POST /yonetim/bildirim-uret yalnız ADMIN', async () => {
    assert.equal((await s.iste('POST', '/yonetim/bildirim-uret', { kullanici: AYSE })).durum, 403)
    const r = await s.iste('POST', '/yonetim/bildirim-uret', { kullanici: ADMIN })
    assert.deepEqual(r.govde, { bildirimSayisi: 3 })
  })

  test('yanlış metot 405 + Allow, olmayan uç 404, korelasyon kimliği yanıta yazılır', async () => {
    const r = await s.iste('DELETE', '/recete/1/kontrol', { kullanici: AYSE })
    assert.equal(r.durum, 405)
    assert.equal(r.basliklar.get('allow'), 'PUT')
    assert.equal((await s.iste('GET', '/hasta/1/asilar', { kullanici: AYSE })).durum, 404)
    const k = await s.iste('GET', '/saglik', { basliklar: { 'X-Correlation-Id': 'kor-42' } })
    assert.equal(k.basliklar.get('x-correlation-id'), 'kor-42')
  })

  test('bozuk URL kodlaması 500 değil 400', async () => {
    for (const yol of ['/hasta/%E0%A4%A/raporlu-ilaclar', '/recete/%E0%A4%A/kontrol', '/bildirimler/%ZZ/okundu']) {
      const metot = yol.startsWith('/recete') ? 'PUT' : yol.startsWith('/bildirimler') ? 'POST' : 'GET'
      const r = await s.iste(metot, yol, { kullanici: AYSE, govde: metot === 'PUT' ? { kontrolTarihi: '2026-12-20' } : undefined })
      assert.equal(r.durum, 400, yol)
      assert.equal(r.govde.kod, 'GECERSIZ_ISTEK')
    }
  })

  test('çok büyük gövde 413', async () => {
    const r = await s.iste('PUT', '/recete/1/kontrol', { kullanici: AYSE, govde: { x: 'a'.repeat(20000) } })
    assert.equal(r.durum, 413)
  })
})

describe('Takip servisi hata eşleme', () => {
  test('veritabanı yoksa 503, beklenmeyen hata ayrıntı sızdırmadan 500', async () => {
    const { TakipHatasi } = await import('../src/is/hatalar.js')
    const depo = sahteDepoOlustur()
    depo.saglik = async () => {
      throw new TakipHatasi('VERITABANI_YOK', 'Veritabanına bağlanılamadı.')
    }
    depo.hastaErisimi = async () => {
      throw new TakipHatasi('VERITABANI_YOK', 'Veritabanına bağlanılamadı.')
    }
    depo.doktorHastalari = async () => {
      throw new Error("Invalid object name 'dbo.Gizli'.")
    }
    const s = await baslat(depo)
    try {
      assert.equal((await s.iste('GET', '/saglik')).durum, 503)
      const r = await s.iste('GET', '/hasta/1/raporlu-ilaclar', { kullanici: AYSE })
      assert.equal(r.durum, 503)
      assert.equal(r.govde.kod, 'VERITABANI_YOK')
      const h = await s.iste('GET', '/doktor/hastalar', { kullanici: DR_CAN })
      assert.equal(h.durum, 500)
      assert.equal(h.govde.mesaj, 'Beklenmeyen bir hata oluştu.')
      assert.ok(s.loglar.some((l) => /Gizli/.test(l.hata ?? '')))
    } finally {
      await s.kapat()
    }
  })
})
