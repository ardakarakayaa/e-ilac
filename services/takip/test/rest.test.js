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

describe('Vital ölçümler', () => {
  let depo
  let s
  before(async () => {
    depo = sahteDepoOlustur({ bugun: '2026-12-01' })
    s = await baslat(depo)
  })
  after(() => s.kapat())

  test('GET vitaller: türe göre özet + grafik için eskiden yeniye ölçümler', async () => {
    const r = await s.iste('GET', '/hasta/1/vitaller', { kullanici: AYSE })
    assert.equal(r.durum, 200)
    assert.equal(r.govde.gun, 30)
    assert.deepEqual(r.govde.turler.map((t) => t.kod), ['NABIZ', 'KAN_SEKERI'])
    const seker = r.govde.turler[1]
    assert.equal(seker.olcumSayisi, 3)
    assert.equal(seker.kritikSayisi, 1)
    assert.equal(seker.sonDeger, 130)
    assert.equal(seker.degisim, -85)
    assert.deepEqual(seker.olcumler.map((o) => o.deger), [120, 215, 130])
    assert.equal(seker.olcumler[1].durum, 'YUKSEK')
    assert.equal(seker.olcumler[0].kod, undefined) // tür üst nesnede
    // 30 günden eski ölçüm listede yok ama değişim hesabında var (son değerden önceki ölçüm)
    const nabiz = r.govde.turler[0]
    assert.equal(nabiz.olcumSayisi, 1)
    assert.equal(nabiz.degisim, -4)
  })

  test('GET vitaller: tur filtresi (büyük/küçük harf), gun ve geçersiz girdiler', async () => {
    const r = await s.iste('GET', '/hasta/1/vitaller?tur=kan_sekeri&gun=7', { kullanici: AYSE })
    assert.equal(r.durum, 200)
    assert.deepEqual(r.govde.turler.map((t) => t.kod), ['KAN_SEKERI'])
    assert.deepEqual(depo.cagrilar.at(-1), { islem: 'vitaller', hastaId: 1, gun: 7, tur: 'KAN_SEKERI' })
    const tanimsiz = await s.iste('GET', '/hasta/1/vitaller?tur=KOLESTEROL', { kullanici: AYSE })
    assert.equal(tanimsiz.durum, 400)
    assert.match(tanimsiz.govde.mesaj, /Tanımsız ölçüm türü/)
    assert.equal((await s.iste('GET', '/hasta/1/vitaller?tur=a%20b', { kullanici: AYSE })).durum, 400)
    assert.equal((await s.iste('GET', '/hasta/1/vitaller?gun=400', { kullanici: AYSE })).durum, 400)
  })

  test('GET vitaller erişimi: yakın ve doktor görür, ilgisiz 403, olmayan hasta 404', async () => {
    assert.equal((await s.iste('GET', '/hasta/1/vitaller', { kullanici: MEHMET })).durum, 200)
    assert.equal((await s.iste('GET', '/hasta/1/vitaller', { kullanici: DR_CAN })).durum, 200)
    assert.equal((await s.iste('GET', '/hasta/1/vitaller', { kullanici: ELIF })).durum, 403)
    assert.equal((await s.iste('GET', '/hasta/999/vitaller', { kullanici: ELIF })).durum, 404)
  })

  test('POST vitaller: kritik değer 201 + durum YUKSEK + bildirim sayısı', async () => {
    const r = await s.iste('POST', '/hasta/1/vitaller', { kullanici: AYSE, govde: { tur: 'kan_sekeri', deger: 250 } })
    assert.equal(r.durum, 201)
    assert.equal(r.govde.kod, 'KAN_SEKERI')
    assert.equal(r.govde.durum, 'YUKSEK')
    assert.equal(r.govde.kritikMi, true)
    assert.equal(r.govde.bildirimSayisi, 2) // yakın Mehmet + Dr. Can (giren Ayşe hariç)
    assert.match(r.govde.mesaj, /normal aralığın \(70-180\) üstünde\. 2 kişiye bildirim gönderildi/)
    assert.equal(depo.cagrilar.at(-1).kaynak, 'MANUEL')
  })

  test('POST vitaller: yakın normal ölçüm girer; ondalık virgül, ofsetli zaman ve not', async () => {
    const r = await s.iste('POST', '/hasta/1/vitaller', {
      kullanici: MEHMET,
      govde: { tur: 'ATES', deger: '36,8', olcumZamani: '2026-12-01T06:30:00Z', kaynak: 'cihaz', notlar: 'kulaktan' },
    })
    assert.equal(r.durum, 201)
    assert.equal(r.govde.durum, 'NORMAL')
    assert.equal(r.govde.kritikMi, false)
    assert.equal(r.govde.bildirimSayisi, 0)
    assert.match(r.govde.mesaj, /normal aralık 35,5-38/)
    assert.deepEqual(depo.cagrilar.at(-1), {
      islem: 'vitalKaydet', hastaId: 1, kullaniciId: 3, tur: 'ATES', deger: 36.8,
      zaman: '2026-12-01T09:30:00', kaynak: 'CIHAZ', notlar: 'kulaktan',
    })
  })

  test('POST vitaller: yetki ve girdi denetimi', async () => {
    const yaz = (kullanici, govde) => s.iste('POST', '/hasta/1/vitaller', { kullanici, govde })
    const doktor = await yaz(DR_CAN, { tur: 'NABIZ', deger: 80 })
    assert.equal(doktor.durum, 403)
    assert.equal(doktor.govde.kod, 'YETKI_YOK')
    assert.equal((await yaz(ELIF, { tur: 'NABIZ', deger: 80 })).durum, 403)
    assert.equal((await s.iste('POST', '/hasta/999/vitaller', { kullanici: ADMIN, govde: { tur: 'NABIZ', deger: 80 } })).durum, 404)
    for (const govde of [
      {},
      { tur: 'NABIZ' },
      { tur: 'NABIZ', deger: 'abc' },
      { tur: 'NABIZ', deger: 80.123 },
      { tur: 'KOLESTEROL', deger: 180 },
      { tur: 'ATES', deger: 375 },
      { tur: 'NABIZ', deger: 80, olcumZamani: '2026-12-01T18:00:00' },
      { tur: 'NABIZ', deger: 80, olcumZamani: 'dun' },
      { tur: 'NABIZ', deger: 80, kaynak: 'TELEFON' },
      { tur: 'NABIZ', deger: 80, notlar: 'x'.repeat(201) },
    ]) {
      const r = await yaz(AYSE, govde)
      assert.equal(r.durum, 400, JSON.stringify(govde))
      assert.equal(r.govde.kod, 'GECERSIZ_ISTEK')
    }
  })

  test('vitaller yalnız GET ve POST kabul eder', async () => {
    const r = await s.iste('DELETE', '/hasta/1/vitaller', { kullanici: AYSE })
    assert.equal(r.durum, 405)
    assert.equal(r.basliklar.get('allow'), 'GET, POST')
  })
})

describe('KPI raporu', () => {
  let depo
  let s
  before(async () => {
    depo = sahteDepoOlustur({ bugun: '2026-12-01' })
    s = await baslat(depo)
  })
  after(() => s.kapat())

  test('GET /raporlar/kpi: ADMIN ve DOKTOR görür, HASTA 403', async () => {
    assert.equal((await s.iste('GET', '/raporlar/kpi', { kullanici: AYSE })).durum, 403)
    const r = await s.iste('GET', '/raporlar/kpi', { kullanici: DR_CAN })
    assert.equal(r.durum, 200)
    assert.equal(r.govde.donem, 'son 30 gün')
    assert.equal(r.govde.panel.tedaviUyumOrani, 89.29)
    assert.equal(r.govde.aylik.length, 3)
    assert.deepEqual(r.govde.aylik.map((a) => a.ay), [10, 11, 12])
    assert.equal(r.govde.veri.guncelMi, true)
    assert.deepEqual(depo.cagrilar.at(-1), { islem: 'kpi', aySayisi: 12 })
    assert.equal((await s.iste('GET', '/raporlar/kpi', { kullanici: ADMIN })).durum, 200)
  })

  test('GET /raporlar/kpi?ay: 1-36', async () => {
    const r = await s.iste('GET', '/raporlar/kpi?ay=2', { kullanici: ADMIN })
    assert.deepEqual(r.govde.aylik.map((a) => a.ay), [11, 12])
    assert.equal((await s.iste('GET', '/raporlar/kpi?ay=50', { kullanici: ADMIN })).durum, 400)
    assert.equal((await s.iste('GET', '/raporlar/kpi?ay=x', { kullanici: ADMIN })).durum, 400)
  })

  test('POST /raporlar/kpi/yenile: yalnız ADMIN, gun varsayılan 35', async () => {
    assert.equal((await s.iste('POST', '/raporlar/kpi/yenile', { kullanici: DR_CAN })).durum, 403)
    const r = await s.iste('POST', '/raporlar/kpi/yenile', { kullanici: ADMIN })
    assert.equal(r.durum, 200)
    assert.deepEqual(r.govde, { yuklenenSatir: 57, sonEtlZamani: '2026-12-01T12:00:00' })
    assert.deepEqual(depo.cagrilar.at(-1), { islem: 'kpiYenile', gun: 35 })
    await s.iste('POST', '/raporlar/kpi/yenile', { kullanici: ADMIN, govde: { gun: 90 } })
    assert.equal(depo.cagrilar.at(-1).gun, 90)
    assert.equal((await s.iste('POST', '/raporlar/kpi/yenile', { kullanici: ADMIN, govde: { gun: 400 } })).durum, 400)
    assert.equal((await s.iste('GET', '/raporlar/kpi/yenile', { kullanici: ADMIN })).durum, 405)
  })

  test('GET /raporlar/olap: ADMIN ve DOKTOR görür, HASTA 403', async () => {
    assert.equal((await s.iste('GET', '/raporlar/olap', { kullanici: AYSE })).durum, 403)
    const r = await s.iste('GET', '/raporlar/olap', { kullanici: DR_CAN })
    assert.equal(r.durum, 200)
    assert.equal(r.govde.kup, 'EIlac')
    assert.equal(r.govde.yillik[0].yil, 2026)
    assert.deepEqual(depo.cagrilar.at(-1), { islem: 'olap' })
    assert.equal((await s.iste('GET', '/raporlar/olap', { kullanici: ADMIN })).durum, 200)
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
