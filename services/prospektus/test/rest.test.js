// Prospektüs REST uçları: bellek içi sahte sorgu; veritabanı ve OpenFDA gerektirmez.
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { uygulamaOlustur, sec } from '../src/uygulama.js'
import { PAROL, sahteOrtam } from './sahte.js'

function baslat(ortam, fda = async () => null, turkce = null) {
  const app = uygulamaOlustur({ sorgu: ortam.sorgu, sql: ortam.sql, fda, turkce })
  return new Promise((coz) => {
    const sunucu = app.listen(0, '127.0.0.1', () => {
      const taban = `http://127.0.0.1:${sunucu.address().port}`
      const iste = async (metot, yol, { govde, basliklar = {} } = {}) => {
        const h = { ...basliklar }
        if (govde !== undefined) h['Content-Type'] = 'application/json'
        const res = await fetch(taban + yol, {
          method: metot,
          headers: h,
          body: govde === undefined ? undefined : JSON.stringify(govde),
        })
        return { durum: res.status, govde: await res.json() }
      }
      coz({ iste, kapat: () => new Promise((k) => sunucu.close(k)) })
    })
  })
}

describe('sec', () => {
  test('yan etki sorusu yan etki paragrafını seçer', () => {
    const p = sec(PAROL, 'Yan etkileri neler?')
    assert.match(p[0], /Yan etki: Nadiren döküntü/)
  })
  test('eşleşme yoksa genel özet üretir', () => {
    const p = sec(PAROL, 'Merhaba')
    assert.equal(p.length, 4)
    assert.match(p[0], /Hangi durumda/)
  })
  test('ne için kullanılır sorusu ilaç kelimesini aç sanmaz', () => {
    const p = sec(PAROL, 'Bu ilaç ne için kullanılır?')
    assert.match(p[0], /Hangi durumda: Hafif ve orta/)
    assert.equal(p.some((x) => /Aç veya tok/.test(x)), false)
  })
})

describe('Prospektüs servisi', () => {
  let ortam
  let s
  before(async () => {
    ortam = sahteOrtam()
    s = await baslat(ortam)
  })
  after(() => s.kapat())

  test('GET /saglik hazır döner', async () => {
    const { durum, govde } = await s.iste('GET', '/saglik')
    assert.equal(durum, 200)
    assert.equal(govde.durum, 'hazir')
    assert.equal(govde.veritabani, 'bagli')
  })

  test('POST /sohbet kimlik yoksa 401, eksik alan 400', async () => {
    const yok = await s.iste('POST', '/sohbet', { govde: { ilacId: 1, soru: 'Nasıl kullanılır?' } })
    assert.equal(yok.durum, 401)
    const eksik = await s.iste('POST', '/sohbet', {
      govde: { soru: 'Nasıl?' },
      basliklar: { 'X-Kullanici-Id': '2' },
    })
    assert.equal(eksik.durum, 400)
  })

  test('POST /sohbet Parol özetini döner ve AsistanMesaj yazar', async () => {
    const { durum, govde } = await s.iste('POST', '/sohbet', {
      govde: { ilacId: 1, soru: 'Ne zaman alınır?' },
      basliklar: { 'X-Kullanici-Id': '2' },
    })
    assert.equal(durum, 200)
    assert.equal(govde.ilac, 'Parol 500 mg')
    assert.match(govde.cevap, /Ne zaman: Günde 3 kez/)
    assert.match(govde.cevap, /tıbbi tavsiye değildir/)
    assert.equal(ortam.kayitlar.length, 1)
  })

  test('bilinmeyen ilaç 404', async () => {
    const { durum, govde } = await s.iste('POST', '/sohbet', {
      govde: { barkod: '000', soru: 'Nedir?' },
      basliklar: { 'X-Kullanici-Id': '2' },
    })
    assert.equal(durum, 404)
    assert.match(govde.mesaj, /İlaç bulunamadı/)
  })
})

describe('Prospektüs sohbet OpenFDA yedeği', () => {
  test('yerel prospektüs yoksa etiket özetinden yanıtlar', async () => {
    const yerelYok = {
      ...PAROL,
      IlacId: 2046,
      Ad: 'PAROL 500 MG 20 TABLET',
      Barkod: '8699717010109',
      Endikasyon: null,
      KullanimSekli: null,
      AclikTokluk: null,
      YanEtkiler: null,
      Uyarilar: null,
      Kaynak: null,
    }
    const s = await baslat(sahteOrtam({ ilac: yerelYok }), async () => ({
      indications: 'For the temporary relief of minor aches and pains.',
      dosage: 'Take 1 tablet every 6 hours.',
      warnings: 'Liver warning.',
      adverse: 'Rare rash.',
      metin: 'For the temporary relief of minor aches and pains.',
    }))
    const { durum, govde } = await s.iste('POST', '/sohbet', {
      govde: { barkod: '8699717010109', soru: 'Bu ilaç ne için kullanılır?' },
      basliklar: { 'X-Kullanici-Id': '2' },
    })
    await s.kapat()
    assert.equal(durum, 200)
    assert.equal(govde.kaynak, 'OPENFDA')
    assert.match(govde.cevap, /OpenFDA etiket özetinden/)
    assert.match(govde.cevap, /minor aches and pains/)
    assert.match(govde.cevap, /tıbbi tavsiye değildir/)
  })

  test('OpenFDA yanıtı Türkçe çeviri varsa Türkçe döner', async () => {
    const yerelYok = {
      ...PAROL,
      IlacId: 2046,
      Ad: 'PAROL 500 MG 20 TABLET',
      Barkod: '8699717010109',
      Endikasyon: null,
      KullanimSekli: null,
      AclikTokluk: null,
      YanEtkiler: null,
      Uyarilar: null,
      Kaynak: null,
    }
    const s = await baslat(
      sahteOrtam({ ilac: yerelYok }),
      async () => ({
        indications: 'For the temporary relief of minor aches and pains.',
        dosage: 'Take 1 tablet every 6 hours.',
        warnings: 'Liver warning.',
        adverse: 'Rare rash.',
        metin: 'For the temporary relief of minor aches and pains.',
      }),
      async () => 'Hafif ağrı ve ateşi geçici olarak hafifletir.',
    )
    const { durum, govde } = await s.iste('POST', '/sohbet', {
      govde: { barkod: '8699717010109', soru: 'Bu ilaç ne için kullanılır?' },
      basliklar: { 'X-Kullanici-Id': '2' },
    })
    await s.kapat()
    assert.equal(durum, 200)
    assert.equal(govde.kaynak, 'OPENFDA')
    assert.match(govde.cevap, /Türkçe üretildi/)
    assert.match(govde.cevap, /Hafif ağrı ve ateşi/)
    assert.doesNotMatch(govde.cevap, /minor aches and pains/)
  })

  test('yerel kayıt varken İngilizce etiket dökümü yanıtta durmaz', async () => {
    const s = await baslat(sahteOrtam(), async () => ({
      indications: 'For the temporary relief of minor aches and pains.',
      metin: 'For the temporary relief of minor aches and pains.',
    }))
    const { durum, govde } = await s.iste('POST', '/sohbet', {
      govde: { ilacId: 1, soru: 'Ne zaman alınır?' },
      basliklar: { 'X-Kullanici-Id': '2' },
    })
    await s.kapat()
    assert.equal(durum, 200)
    assert.match(govde.cevap, /Ne zaman: Günde 3 kez/)
    assert.doesNotMatch(govde.cevap, /minor aches and pains/)
    assert.match(govde.cevap, /tıbbi tavsiye değildir/)
  })

  test('yerel kayıt ve etiket yoksa 404', async () => {
    const yerelYok = {
      ...PAROL,
      Endikasyon: null,
      KullanimSekli: null,
      AclikTokluk: null,
      YanEtkiler: null,
      Uyarilar: null,
      Kaynak: null,
    }
    const s = await baslat(sahteOrtam({ ilac: yerelYok }), async () => null)
    const { durum, govde } = await s.iste('POST', '/sohbet', {
      govde: { ilacId: 1, soru: 'Nedir?' },
      basliklar: { 'X-Kullanici-Id': '2' },
    })
    await s.kapat()
    assert.equal(durum, 404)
    assert.match(govde.mesaj, /etiket özeti yok/)
  })
})

describe('Prospektüs sağlık hatası', () => {
  test('veritabanı yoksa /saglik 503', async () => {
    const s = await baslat(sahteOrtam({ saglikHata: true }))
    const { durum, govde } = await s.iste('GET', '/saglik')
    await s.kapat()
    assert.equal(durum, 503)
    assert.equal(govde.veritabani, 'yok')
  })
})
