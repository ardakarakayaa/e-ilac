// İlaç tanıma servisi REST uçları: gerçek HTTP sunucusu + sahte depo + sahte AI (ağ ve veritabanı gerektirmez).
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { sunucuOlustur } from '../src/sunucu.js'
import { ServisHatasi } from '../src/is/hatalar.js'
import { sahteAiOlustur, sahteDepoOlustur } from './sahte-depo.js'
import { baslat } from './yardimci.js'

const ADMIN = [1, 'ADMIN']
const AYSE = [2, 'HASTA']
const GS = String.fromCharCode(29)
const JPEG = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]).toString('base64')
const PNG_AMA_JPEG_DIYOR = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(200, 1)]).toString('base64')

describe('İlaç tanıma servisi (AI açık)', () => {
  let depo
  let ai
  let s
  before(async () => {
    depo = sahteDepoOlustur()
    ai = sahteAiOlustur()
    s = await baslat(sunucuOlustur, depo, { ai, bugun: () => '2026-12-21' })
  })
  after(() => s.kapat())

  test('GET /saglik AI durumunu gösterir', async () => {
    const r = await s.iste('GET', '/saglik')
    assert.equal(r.govde.ai, 'hazir')
    assert.equal(r.govde.model, 'sahte-model')
  })

  test('GET /kamera herkese açık HTML + CSP', async () => {
    const r = await s.iste('GET', '/kamera')
    assert.equal(r.durum, 200)
    assert.match(r.basliklar.get('content-type'), /text\/html/)
    assert.match(r.basliklar.get('content-security-policy'), /default-src 'none'/)
    assert.match(r.govde, /BarcodeDetector/)
    assert.match(r.govde, /speechSynthesis/)
  })

  test('barkod: katalogdan ilaç + özet yolu; katalog eşleşince kontrol hanesi uyarısı verilmez', async () => {
    const r = await s.iste('GET', '/barkod/8699514010103', { kullanici: AYSE })
    assert.equal(r.durum, 200)
    assert.equal(r.govde.ilac.ad, 'Parol 500 mg')
    assert.equal(r.govde.ozetYolu, '/api/ilac-tanima/ilac/4/ozet')
    assert.deepEqual(r.govde.uyarilar.map((u) => u.kod), [])
    assert.deepEqual(depo.loglar.at(-1), { kullaniciId: 2, yontem: 'BARKOD', okunan: '8699514010103', ilacId: 4, basarili: true, korelasyonId: depo.loglar.at(-1).korelasyonId })
  })

  test('barkod: geçersiz biçim 400, katalogda yok 404 (ve loglanır)', async () => {
    assert.equal((await s.iste('GET', '/barkod/12AB', { kullanici: AYSE })).govde.kod, 'GECERSIZ_BARKOD')
    const yok = await s.iste('GET', '/barkod/4006381333931', { kullanici: AYSE })
    assert.equal(yok.durum, 404)
    assert.equal(yok.govde.kod, 'ILAC_BULUNAMADI')
    assert.equal(depo.loglar.at(-1).basarili, false)
  })

  test('oku: karekod (GTIN-14 + SN + SKT + parti) ve son kullanma uyarısı', async () => {
    const kod = `]d2010869956909071721SERI001${GS}17261231${GS}10LOT7`
    const r = await s.iste('POST', '/oku', { kullanici: AYSE, govde: { kod } })
    assert.equal(r.durum, 200)
    assert.equal(r.govde.okunan.tur, 'KAREKOD')
    assert.equal(r.govde.okunan.seriNo, 'SERI001')
    assert.equal(r.govde.ilac.ad, 'Glifor 1000 mg')
    assert.equal(r.govde.uyarilar[0].kod, 'SKT_YAKLASIYOR')
    assert.match(r.govde.uyarilar[0].mesaj, /10 gün kaldı \(31\.12\.2026\)/)

    const gecmis = await s.iste('POST', '/oku', { kullanici: AYSE, govde: { kod: '(01)08699569090717(17)261130(10)X' } })
    assert.equal(gecmis.govde.uyarilar[0].kod, 'SKT_GECMIS')
    assert.equal(gecmis.govde.uyarilar[0].seviye, 'KRITIK')
  })

  test('oku: ilaç kodu olmayan içerik 422', async () => {
    const r = await s.iste('POST', '/oku', { kullanici: AYSE, govde: { kod: 'https://ornek.com/menu' } })
    assert.equal(r.durum, 422)
    assert.equal(r.govde.kod, 'TANINAMADI')
  })

  test('gorsel: AI ilaç adını okur, ad + doz ile tek eşleşme', async () => {
    const r = await s.iste('POST', '/gorsel', { kullanici: AYSE, govde: { gorsel: JPEG } })
    assert.equal(r.durum, 200)
    assert.equal(r.govde.eslesme, 'AD')
    assert.equal(r.govde.ilac.ilacId, 4)
    assert.equal(ai.cagrilar.at(-1).mimeType, 'image/jpeg')
    assert.deepEqual(depo.cagrilar.at(-1), { islem: 'adlaAra', ad: 'Parol', doz: '500 mg' })
  })

  test('gorsel: AI barkod rakamlarını okursa barkodla eşleşir', async () => {
    ai.gorselYaniti = { ilacMi: true, barkod: '8699522520015', gtin: null, ilacAdi: 'Calpol', doz: null }
    const r = await s.iste('POST', '/gorsel', { kullanici: AYSE, govde: { gorsel: JPEG } })
    assert.equal(r.govde.eslesme, 'BARKOD')
    assert.equal(r.govde.ilac.ad, 'Calpol 120 mg/5 ml')
  })

  test('gorsel: birden çok aday, katalogda yok ve ilaç olmayan fotoğraf', async () => {
    ai.gorselYaniti = { ilacMi: true, ilacAdi: 'Gl', doz: null }
    const adaylar = await s.iste('POST', '/gorsel', { kullanici: AYSE, govde: { gorsel: JPEG } })
    assert.equal(adaylar.govde.eslesme, 'ADAYLAR')
    assert.equal(adaylar.govde.adaylar.length, 2)

    ai.gorselYaniti = { ilacMi: true, ilacAdi: 'Bilinmez', doz: null }
    const yok = await s.iste('POST', '/gorsel', { kullanici: AYSE, govde: { gorsel: JPEG } })
    assert.equal(yok.govde.eslesme, 'YOK')
    assert.match(yok.govde.mesaj, /"Bilinmez" katalogda bulunamadı/)

    ai.gorselYaniti = { ilacMi: false }
    assert.equal((await s.iste('POST', '/gorsel', { kullanici: AYSE, govde: { gorsel: JPEG } })).durum, 422)
  })

  test('gorsel: tür/imza uyuşmazlığı 415, desteklenmeyen tür 415, bozuk base64 400', async () => {
    assert.equal((await s.iste('POST', '/gorsel', { kullanici: AYSE, govde: { gorsel: PNG_AMA_JPEG_DIYOR } })).durum, 415)
    const bmp = 'data:image/bmp;base64,' + 'Qk0'.repeat(60)
    assert.equal((await s.iste('POST', '/gorsel', { kullanici: AYSE, govde: { gorsel: bmp } })).durum, 415)
    assert.equal((await s.iste('POST', '/gorsel', { kullanici: AYSE, govde: { gorsel: 'data:image/jpeg;base64,' + '@'.repeat(200) } })).durum, 400)
  })

  test('gorsel: 16 KB üstü gövde kabul edilir, 7 MB üstü 413', async () => {
    const buyuk = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(100 * 1024)]).toString('base64')
    ai.gorselYaniti = { ilacMi: true, ilacAdi: 'Parol', doz: '500' }
    assert.equal((await s.iste('POST', '/gorsel', { kullanici: AYSE, govde: { gorsel: buyuk } })).durum, 200)
    const cokBuyuk = await s.iste('POST', '/gorsel', { kullanici: AYSE, govde: { gorsel: 'A'.repeat(7 * 1024 * 1024 + 10) } })
    assert.equal(cokBuyuk.durum, 413)
    assert.equal((await s.iste('POST', '/oku', { kullanici: AYSE, govde: { kod: 'x'.repeat(17 * 1024) } })).durum, 413)
  })

  test('ozet: AI özeti + sesli metin + kaynak; ikinci çağrı önbellekten', async () => {
    const r = await s.iste('GET', '/ilac/4/ozet', { kullanici: AYSE })
    assert.equal(r.durum, 200)
    assert.equal(r.govde.uretim.yontem, 'AI')
    assert.equal(r.govde.uretim.onbellek, false)
    assert.equal(r.govde.kaynak.tur, 'PROSPEKTUS_OZETI')
    assert.equal(r.govde.kaynak.metin, undefined)
    assert.match(r.govde.kaynak.sha256, /^[0-9a-f]{64}$/)
    assert.match(r.govde.sesliMetin, /^Parol 500 mg\. Ne için kullanılır: Ağrıyı ve ateşi azaltmak için kullanılır\. /)
    assert.match(r.govde.sesliMetin, /Aç ya da tok alınabilir\./)
    assert.match(r.govde.sesliMetin, /tıbbi tavsiye değildir/)
    const gonderilen = ai.cagrilar.at(-1)
    assert.match(gonderilen.kaynakMetin, /^Endikasyon: Ağrı ve ateş\./)

    const cagriSayisi = ai.cagrilar.length
    const ikinci = await s.iste('GET', '/ilac/4/ozet', { kullanici: AYSE })
    assert.equal(ikinci.govde.uretim.onbellek, true)
    assert.equal(ai.cagrilar.length, cagriSayisi)
  })

  test('ozet: AI hata verirse kayıtlı prospektüs alanlarına düşer', async () => {
    ai.ozetHatasi = new ServisHatasi('AI_HATASI', 'AI servisi zamanında yanıt vermedi.')
    const r = await s.iste('GET', '/ilac/1/ozet', { kullanici: AYSE })
    ai.ozetHatasi = null
    assert.equal(r.durum, 200)
    assert.equal(r.govde.uretim.yontem, 'KURAL')
    assert.equal(r.govde.ozet.acTok, 'TOK')
    assert.deepEqual(r.govde.ozet.sikYanEtkiler, ['Bulantı.', 'ishal.', 'metalik tat.'])
  })

  test('ozet: OpenFDA kaynağı varsa yerel prospektüs olmasa da özet döner', async () => {
    const fdaS = await baslat(sunucuOlustur, sahteDepoOlustur(), {
      ai,
      bugun: () => '2026-12-21',
      fda: async () => ({
        metin: 'Indications and usage: Used to improve glycemic control in adults with type 2 diabetes mellitus.',
        indications: 'Used to improve glycemic control in adults with type 2 diabetes mellitus.',
        dosage: 'The usual starting dose is 500 mg twice a day.',
        url: 'https://open.fda.gov/apis/drug/label/',
      }),
    })
    try {
      const r = await fdaS.iste('GET', '/ilac/2/ozet', { kullanici: AYSE })
      assert.equal(r.durum, 200)
      assert.equal(r.govde.kaynak.tur, 'OPENFDA')
      assert.equal(r.govde.ozet.neIcinKullanilir, 'Ağrıyı ve ateşi azaltmak için kullanılır.')
      const ikinci = await fdaS.iste('GET', '/ilac/2/ozet', { kullanici: AYSE })
      assert.equal(ikinci.durum, 200)
      assert.equal(ikinci.govde.uretim.onbellek, true)
      assert.equal(ikinci.govde.kaynak.tur, 'PROSPEKTUS_OZETI')
      assert.equal(ikinci.govde.ozet.neIcinKullanilir, 'Ağrıyı ve ateşi azaltmak için kullanılır.')
    } finally {
      await fdaS.kapat()
    }
  })

  test('ozet: belge yoksa TİTCK KT metni bir kez alınır ve sonraki çağrı önbellekten gelir', async () => {
    const kt = 'KULLANMA TALİMATI. Glukofen 1000 mg film kaplı tablet. Ağızdan alınır. ' + 'Bu ilacı kullanmadan önce bu talimatı dikkatlice okuyunuz. '.repeat(3).trim()
    let cekim = 0
    const depoKt = sahteDepoOlustur()
    const ktS = await baslat(sunucuOlustur, depoKt, {
      ai,
      bugun: () => '2026-12-21',
      kubkt: async () => {
        cekim += 1
        return { belgeTuru: 'KT', kaynakUrl: 'https://titck.gov.tr/storage/Archive/2020/kubKtAttachments/ornek.pdf', belgeTarihi: '2020-02-11', metin: kt }
      },
    })
    try {
      const r = await ktS.iste('GET', '/ilac/2/ozet', { kullanici: AYSE })
      assert.equal(r.durum, 200)
      assert.equal(r.govde.kaynak.tur, 'KT')
      assert.equal(r.govde.kaynak.url, 'https://titck.gov.tr/storage/Archive/2020/kubKtAttachments/ornek.pdf')
      assert.equal(ai.cagrilar.at(-1).kaynakMetin, kt)
      assert.equal(cekim, 1)
      const ikinci = await ktS.iste('GET', '/ilac/2/ozet', { kullanici: AYSE })
      assert.equal(ikinci.govde.uretim.onbellek, true)
      assert.equal(cekim, 1)
    } finally {
      await ktS.kapat()
    }
  })

  test('ozet: prospektüsü olmayan ilaç 404, yenile yalnız ADMIN', async () => {
    assert.equal((await s.iste('GET', '/ilac/2/ozet', { kullanici: AYSE })).govde.kod, 'PROSPEKTUS_YOK')
    assert.equal((await s.iste('GET', '/ilac/99/ozet', { kullanici: AYSE })).govde.kod, 'ILAC_BULUNAMADI')
    assert.equal((await s.iste('GET', '/ilac/4/ozet?yenile=true', { kullanici: AYSE })).durum, 403)
    const admin = await s.iste('GET', '/ilac/4/ozet?yenile=true', { kullanici: ADMIN })
    assert.equal(admin.govde.uretim.onbellek, false)
  })

  test('yönetim: ADMIN resmi KT yükler, sonraki özet KT metninden üretilir', async () => {
    const kt = 'KULLANMA TALİMATI. Glukofen 1000 mg film kaplı tablet. Ağızdan alınır. ' + 'Bu ilacı kullanmadan önce bu talimatı dikkatlice okuyunuz. '.repeat(3).trim()
    assert.equal((await s.iste('PUT', '/yonetim/ilac/2/belge', { kullanici: AYSE, govde: { metin: kt } })).durum, 403)
    const kotuUrl = await s.iste('PUT', '/yonetim/ilac/2/belge', { kullanici: ADMIN, govde: { metin: kt, kaynakUrl: 'http://x' } })
    assert.equal(kotuUrl.durum, 400)
    const r = await s.iste('PUT', '/yonetim/ilac/2/belge', {
      kullanici: ADMIN,
      govde: { belgeTuru: 'KT', metin: kt, kaynakUrl: 'https://titck.gov.tr/kubkt', belgeTarihi: '2026-05-10' },
    })
    assert.equal(r.durum, 200)
    assert.equal(r.govde.karakter, kt.length)

    const ozet = await s.iste('GET', '/ilac/2/ozet', { kullanici: AYSE })
    assert.equal(ozet.durum, 200)
    assert.equal(ozet.govde.kaynak.tur, 'KT')
    assert.equal(ozet.govde.kaynak.url, 'https://titck.gov.tr/kubkt')
    assert.equal(ai.cagrilar.at(-1).kaynakMetin, kt)
  })

  test('ara: adla arama, kısa sorgu 400', async () => {
    const r = await s.iste('GET', '/ara?ad=glu', { kullanici: AYSE })
    assert.deepEqual(r.govde.ilaclar.map((i) => i.ad), ['Glukofen 1000 mg'])
    assert.equal((await s.iste('GET', '/ara?ad=g', { kullanici: AYSE })).durum, 400)
  })

  test('kimlik başlığı yoksa korumalı uçlar 401', async () => {
    assert.equal((await s.iste('GET', '/barkod/8699514010103')).durum, 401)
  })
})

describe('İlaç tanıma servisi (AI kapalı)', () => {
  let s
  before(async () => {
    s = await baslat(sunucuOlustur, sahteDepoOlustur(), { ai: null, bugun: () => '2026-12-21' })
  })
  after(() => s.kapat())

  test('barkod çalışır, fotoğraf 503 AI_KAPALI, özet kural tabanlı', async () => {
    assert.equal((await s.iste('GET', '/saglik')).govde.ai, 'kapali')
    assert.equal((await s.iste('GET', '/barkod/8699569090717', { kullanici: AYSE })).durum, 200)
    const g = await s.iste('POST', '/gorsel', { kullanici: AYSE, govde: { gorsel: JPEG } })
    assert.equal(g.durum, 503)
    assert.equal(g.govde.kod, 'AI_KAPALI')
    const o = await s.iste('GET', '/ilac/1/ozet', { kullanici: AYSE })
    assert.equal(o.govde.uretim.yontem, 'KURAL')
    assert.equal(o.govde.ozet.neIcinKullanilir, 'Tip 2 diyabette kan şekerinin kontrolü.')
    assert.match(o.govde.sesliMetin, /Tok karnına, yemekle birlikte alınır\./)
  })
})
