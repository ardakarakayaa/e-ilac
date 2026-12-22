import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { yayinlayiciOlustur } from '../src/eczane/yayinlayici.js'
import { AZAMI_KAYIT, ilAnahtari, kayitDefteriOlustur, KayitHatasi } from '../src/kayit/kayitDefteri.js'
import { kayitSunucuOlustur } from '../src/kayit/kayitSunucu.js'

const moda = { eczaneKodu: 'ECZ-34-001', il: 'İstanbul', ilce: 'Kadıköy', adres: 'http://127.0.0.1:4101/soap' }
const kizilay = { eczaneKodu: 'ECZ-06-001', il: 'Ankara', ilce: 'Çankaya', adres: 'http://127.0.0.1:4102/soap' }
const karsiyaka = { eczaneKodu: 'ECZ-35-001', il: 'İzmir', ilce: 'Karşıyaka', adres: 'http://127.0.0.1:4103/soap' }

function saatli(omurMs = 10000) {
  const saat = { an: 1_000_000 }
  return { saat, defter: kayitDefteriOlustur({ omurMs, simdi: () => saat.an }) }
}

describe('Kayit defteri: yayinla ve bul', () => {
  it('yayinlanan eczane il ile bulunur; baska ilde bulunmaz', () => {
    const { defter } = saatli()
    defter.yayinla(moda)
    defter.yayinla(kizilay)
    assert.deepEqual(defter.bul({ il: 'İstanbul' }), [moda])
    assert.deepEqual(defter.bul({ il: 'Ankara' }), [kizilay])
    assert.deepEqual(defter.bul({ il: 'Izmir' }), [])
  })

  it('il karsilastirmasi buyuk-kucuk harf ve Turkce karakterden bagimsizdir (Izmir = İzmir)', () => {
    const { defter } = saatli()
    defter.yayinla(karsiyaka)
    for (const il of ['İzmir', 'Izmir', 'izmir', 'IZMIR', 'İZMİR', 'ızmir', ' Izmir ']) {
      assert.deepEqual(defter.bul({ il }), [karsiyaka], il)
    }
    // yayin tarafinda ASCII yazimi, aramada Turkce yazim da eslesir
    const { defter: ikinci } = saatli()
    ikinci.yayinla({ ...kizilay, il: 'Istanbul', eczaneKodu: 'ECZ-34-002' })
    assert.equal(ikinci.bul({ il: 'İstanbul' }).length, 1)
    assert.equal(ilAnahtari('ŞANLIURFA'), ilAnahtari('Şanlıurfa'))
    assert.equal(ilAnahtari('Çanakkale'), ilAnahtari('CANAKKALE'))
  })

  it('ayni eczane tekrar yayinlanirsa guncellenir, cogalmaz', () => {
    const { defter } = saatli()
    assert.equal(defter.yayinla(moda).yeni, true)
    const ikinci = defter.yayinla({ ...moda, adres: 'http://127.0.0.1:5000/soap' })
    assert.equal(ikinci.yeni, false)
    assert.equal(defter.sayi(), 1)
    assert.equal(defter.bul({ eczaneKodu: 'ECZ-34-001' })[0].adres, 'http://127.0.0.1:5000/soap')
  })

  it('ayni ilde birden cok eczane eczane koduna gore sirali doner', () => {
    const { defter } = saatli()
    defter.yayinla({ ...moda, eczaneKodu: 'ECZ-34-002' })
    defter.yayinla(moda)
    assert.deepEqual(defter.bul({ il: 'Istanbul' }).map((e) => e.eczaneKodu), ['ECZ-34-001', 'ECZ-34-002'])
  })

  it('gecersiz girdiler KayitHatasi (400) firlatir', () => {
    const { defter } = saatli()
    const hatali = [
      null,
      { ...moda, eczaneKodu: 'ECZ-1-1' },
      { ...moda, il: '' },
      { ...moda, il: 'x'.repeat(41) },
      { ...moda, ilce: undefined },
      { ...moda, adres: 'ftp://127.0.0.1/soap' },
      { ...moda, adres: 'http://kullanici:parola@127.0.0.1/soap' },
      { ...moda, adres: 'adres degil' },
    ]
    for (const girdi of hatali) {
      assert.throws(() => defter.yayinla(girdi), (e) => e instanceof KayitHatasi && e.durum === 400, JSON.stringify(girdi))
    }
    assert.throws(() => defter.bul({}), (e) => e.durum === 400)
    assert.equal(defter.sayi(), 0)
  })

  it('kayit sayisi sinirlidir', () => {
    const { defter } = saatli()
    for (let n = 0; n < AZAMI_KAYIT; n += 1) {
      defter.yayinla({ ...moda, eczaneKodu: `ECZ-${String(n % 100).padStart(2, '0')}-${String(Math.floor(n / 100)).padStart(3, '0')}` })
    }
    assert.throws(() => defter.yayinla({ ...moda, eczaneKodu: 'ECZ-99-999' }), (e) => e.durum === 503)
    // var olan kayit yine de yenilenebilir
    assert.equal(defter.yayinla({ ...moda, eczaneKodu: 'ECZ-00-000' }).yeni, false)
  })
})

describe('Kayit defteri: canlilik ve sure dolumu', () => {
  it('suresi dolan kayit listeden duser', () => {
    const { defter, saat } = saatli(10000)
    defter.yayinla(moda)
    saat.an += 9999
    assert.equal(defter.bul({ il: 'Istanbul' }).length, 1)
    saat.an += 1
    assert.deepEqual(defter.bul({ il: 'Istanbul' }), [])
    assert.equal(defter.sayi(), 0)
  })

  it('canlilik bildirimi sureyi uzatir; sure dolduktan sonra false doner', () => {
    const { defter, saat } = saatli(10000)
    defter.yayinla(moda)
    saat.an += 8000
    assert.equal(defter.canlilik('ECZ-34-001'), true)
    saat.an += 8000 // ilk yayindan 16 sn, ama son canlilikdan 8 sn
    assert.equal(defter.bul({ il: 'Istanbul' }).length, 1)
    saat.an += 2000
    assert.equal(defter.canlilik('ECZ-34-001'), false)
    assert.equal(defter.bul({ il: 'Istanbul' }).length, 0)
  })

  it('bilinmeyen eczane icin canlilik false; kaldir kaydi hemen dusurur', () => {
    const { defter } = saatli()
    assert.equal(defter.canlilik('ECZ-34-001'), false)
    defter.yayinla(moda)
    assert.equal(defter.kaldir('ECZ-34-001'), true)
    assert.equal(defter.kaldir('ECZ-34-001'), false)
    assert.deepEqual(defter.bul({ il: 'Istanbul' }), [])
  })
})

describe('Kayit defteri: HTTP arayuzu', () => {
  let sunucu, taban, saat, defter
  beforeEach(async () => {
    ;({ saat, defter } = saatli(10000))
    sunucu = kayitSunucuOlustur({ defter, log: () => {} })
    await new Promise((coz) => sunucu.listen(0, '127.0.0.1', coz))
    taban = `http://127.0.0.1:${sunucu.address().port}`
  })
  afterEach(() => new Promise((coz) => sunucu.close(coz)))

  const post = (yol, govde) => fetch(`${taban}${yol}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: typeof govde === 'string' ? govde : JSON.stringify(govde) })

  it('POST /yayinla 201 sonra 200, GET /bul Turkce olmayan il yazimiyla da bulur', async () => {
    assert.equal((await post('/yayinla', karsiyaka)).status, 201)
    assert.equal((await post('/yayinla', karsiyaka)).status, 200)
    const yanit = await fetch(`${taban}/bul?il=Izmir`)
    assert.equal(yanit.status, 200)
    assert.deepEqual(await yanit.json(), { eczaneler: [karsiyaka] })
    assert.deepEqual(await (await fetch(`${taban}/bul?il=${encodeURIComponent('İZMİR')}`)).json(), { eczaneler: [karsiyaka] })
  })

  it('sure dolunca /bul bos doner; /canlilik 404 (yeniden yayinlama sinyali)', async () => {
    await post('/yayinla', moda)
    saat.an += 10000
    assert.deepEqual(await (await fetch(`${taban}/bul?il=Istanbul`)).json(), { eczaneler: [] })
    const yanit = await post('/canlilik', { eczaneKodu: 'ECZ-34-001' })
    assert.equal(yanit.status, 404)
    assert.equal((await yanit.json()).kod, 'KAYIT_YOK')
  })

  it('POST /canlilik 204; POST /kaldir 204 (kayit yoksa da)', async () => {
    await post('/yayinla', moda)
    assert.equal((await post('/canlilik', { eczaneKodu: 'ECZ-34-001' })).status, 204)
    assert.equal((await post('/kaldir', { eczaneKodu: 'ECZ-34-001' })).status, 204)
    assert.equal((await post('/kaldir', { eczaneKodu: 'ECZ-34-001' })).status, 204)
    assert.equal(defter.sayi(), 0)
  })

  it('hata durumlari: bozuk JSON 400, gecersiz kayit 400, parametresiz /bul 400, 404, 405, 413', async () => {
    assert.equal((await post('/yayinla', '{bozuk')).status, 400)
    const gecersiz = await post('/yayinla', { ...moda, adres: 'javascript:alert(1)' })
    assert.equal(gecersiz.status, 400)
    assert.equal((await gecersiz.json()).kod, 'GECERSIZ_ISTEK')
    assert.equal((await fetch(`${taban}/bul`)).status, 400)
    assert.equal((await fetch(`${taban}/yok`)).status, 404)
    const yanlis = await fetch(`${taban}/yayinla`)
    assert.equal(yanlis.status, 405)
    assert.equal(yanlis.headers.get('allow'), 'POST')
    assert.equal((await post('/yayinla', 'x'.repeat(9 * 1024))).status, 413)
  })

  it('/saglik ve X-Correlation-Id', async () => {
    const yanit = await fetch(`${taban}/saglik`, { headers: { 'X-Correlation-Id': 'kayit-1' } })
    assert.equal(yanit.status, 200)
    assert.equal(yanit.headers.get('x-correlation-id'), 'kayit-1')
    assert.equal((await yanit.json()).durum, 'hazir')
  })
})

describe('Eczane yayinlayici', () => {
  let sunucu, taban, saat, defter
  const logKaydi = []
  beforeEach(async () => {
    logKaydi.length = 0
    ;({ saat, defter } = saatli(10000))
    sunucu = kayitSunucuOlustur({ defter, log: () => {} })
    await new Promise((coz) => sunucu.listen(0, '127.0.0.1', coz))
    taban = `http://127.0.0.1:${sunucu.address().port}`
  })
  afterEach(() => new Promise((coz) => sunucu.close(coz)))

  const olustur = (kayitUrl = taban) =>
    yayinlayiciOlustur({ kayitUrl, kayit: moda, aralikMs: 1e6, log: (seviye, alanlar) => logKaydi.push({ seviye, ...alanlar }), zamanAsimiMs: 500 })

  it('ilk turda yayinlar, sonraki turlarda canlilik bildirir', async () => {
    const y = olustur()
    await y.tur()
    assert.equal(defter.sayi(), 1)
    saat.an += 8000
    await y.tur() // canlilik: sure uzar
    saat.an += 8000
    assert.equal(defter.bul({ il: 'Istanbul' }).length, 1)
  })

  it('kayit defteri kaydi unutursa (sure doldu) kendini yeniden yayinlar', async () => {
    const y = olustur()
    await y.tur()
    saat.an += 20000
    assert.equal(defter.sayi(), 0)
    await y.tur() // canlilik 404 -> yeniden yayinla
    assert.equal(defter.bul({ il: 'Istanbul' }).length, 1)
  })

  it('kayit defteri kapaliyken hata verir ama dusmez, acilinca yayinlar; ayni hata tekrar loglanmaz', async () => {
    const kapali = olustur('http://127.0.0.1:9') // dinleyen yok
    await kapali.tur()
    await kapali.tur()
    assert.equal(logKaydi.filter((k) => k.olay === 'kayit_defterine_ulasilamadi').length, 1)
    const y = olustur()
    await y.tur()
    assert.equal(defter.sayi(), 1)
  })

  it('durdur kaydi hemen dusurur', async () => {
    const y = olustur()
    await y.tur()
    await y.durdur()
    assert.equal(defter.sayi(), 0)
  })
})
