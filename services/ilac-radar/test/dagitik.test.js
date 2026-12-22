// Dagitik yapi: gercek kayit defteri + gercek eczane stok servisleri (rastgele portlar) + uzak stok kaynagiyla calisan broker.
// Veritabani gerekmez (depo sahte); stok yalniz eczane servislerinden gelir.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { eczaneSunucuOlustur } from '../src/eczane/eczaneSunucu.js'
import { yayinlayiciOlustur } from '../src/eczane/yayinlayici.js'
import { kayitDefteriOlustur } from '../src/kayit/kayitDefteri.js'
import { kayitSunucuOlustur } from '../src/kayit/kayitSunucu.js'
import { uzakKaynakOlustur } from '../src/veri/stokKaynagi.js'
import { AYSE, GLIFOR, GLUKOFEN, etiket, kimlikBasligi, soapCagir, sunucuBaslat } from './yardimci.js'
import { sahteDepoOlustur } from './sahte-depo.js'

const dinle = (sunucu) => new Promise((coz) => sunucu.listen(0, '127.0.0.1', () => coz(sunucu.address().port)))
const kapat = (sunucu) => new Promise((coz) => { sunucu.closeAllConnections?.(); sunucu.close(coz) })

const ECZANELER = [
  { eczaneKodu: 'ECZ-34-001', il: 'İstanbul', ilce: 'Kadıköy' },
  { eczaneKodu: 'ECZ-06-001', il: 'Ankara', ilce: 'Çankaya' },
  { eczaneKodu: 'ECZ-35-001', il: 'İzmir', ilce: 'Karşıyaka' },
  { eczaneKodu: 'ECZ-34-002', il: 'İstanbul', ilce: 'Beşiktaş' }, // ayni ilde ikinci eczane (yalniz kaynak testinde)
]

describe('Dagitik stok sorgusu', () => {
  let klasor, saat, defter, kayitSunucu, kayitUrl
  let eczaneler // eczaneKodu -> { sunucu, yayin, gelenler }
  let kayitliLog, kaynak, s

  const eczaneBaslat = async (kayit) => {
    const gelenler = []
    const sunucu = eczaneSunucuOlustur({
      eczaneKodu: kayit.eczaneKodu,
      stokDosyasi: path.join(klasor, 'stok.json'),
      log: (seviye, alanlar) => gelenler.push(alanlar),
    })
    const port = await dinle(sunucu)
    const yayin = yayinlayiciOlustur({ kayitUrl, kayit: { ...kayit, adres: `http://127.0.0.1:${port}/soap` }, aralikMs: 1e6, log: () => {}, zamanAsimiMs: 500 })
    await yayin.tur()
    eczaneler.set(kayit.eczaneKodu, { sunucu, yayin, gelenler })
  }
  const eczaneKapat = (kod) => kapat(eczaneler.get(kod).sunucu) // yayin durdurulmaz: kayit defterinde kalir (cokme benzetimi)

  beforeEach(async () => {
    klasor = fs.mkdtempSync(path.join(os.tmpdir(), 'dagitik-'))
    fs.writeFileSync(
      path.join(klasor, 'stok.json'),
      JSON.stringify({
        'ECZ-34-001': { [GLIFOR]: 0, [GLUKOFEN]: 6 },
        'ECZ-06-001': { [GLIFOR]: 4, [GLUKOFEN]: 0 },
        'ECZ-35-001': { [GLIFOR]: 1, [GLUKOFEN]: 8 },
        'ECZ-34-002': { [GLIFOR]: 2, [GLUKOFEN]: 3 },
      }),
    )
    saat = { an: 1_000_000 }
    defter = kayitDefteriOlustur({ omurMs: 10000, simdi: () => saat.an })
    kayitSunucu = kayitSunucuOlustur({ defter, log: () => {} })
    kayitUrl = `http://127.0.0.1:${await dinle(kayitSunucu)}`
    eczaneler = new Map()
    for (const e of ECZANELER) await eczaneBaslat(e)
    kayitliLog = []
    kaynak = uzakKaynakOlustur({ kayitUrl, zamanAsimiMs: 500, log: (seviye, alanlar) => kayitliLog.push({ seviye, ...alanlar }) })
    s = await sunucuBaslat(sahteDepoOlustur({ kaynak }))
  })

  afterEach(async () => {
    await s.kapat()
    for (const { sunucu } of eczaneler.values()) await kapat(sunucu)
    await kapat(kayitSunucu)
    fs.rmSync(klasor, { recursive: true, force: true })
  })

  const stok = async (barkod, il, ek = '') => {
    const yanit = await fetch(`${s.taban}/stok?barkod=${barkod}&il=${encodeURIComponent(il)}${ek}`)
    return { durum: yanit.status, govde: await yanit.json(), baslik: yanit.headers }
  }

  it('broker stogu eczane servislerinden SOAP ile alir (il yazimindan bagimsiz)', async () => {
    for (const il of ['Istanbul', 'İstanbul', 'istanbul']) {
      const { durum, govde } = await stok(GLUKOFEN, il)
      assert.equal(durum, 200)
      assert.equal(govde.eczaneler.length, 1) // eczaneleri katalog (DB) belirler; ECZ-34-002 katalogda yok
      assert.deepEqual([govde.eczaneler[0].eczaneKodu, govde.eczaneler[0].adet], ['ECZ-34-001', 6])
    }
    assert.equal(eczaneler.get('ECZ-34-001').gelenler.some((g) => g.yol === '/soap'), true)
    assert.equal(eczaneler.get('ECZ-06-001').gelenler.length, 0) // baska ildeki eczaneye sorulmadi
  })

  it('stok degisince broker yeni degeri gorur (stok verisinin sahibi eczanedir)', async () => {
    assert.equal((await stok(GLUKOFEN, 'Istanbul')).govde.eczaneler[0].adet, 6)
    const dosya = path.join(klasor, 'stok.json')
    const veri = JSON.parse(fs.readFileSync(dosya, 'utf8'))
    veri['ECZ-34-001'][GLUKOFEN] = 2
    fs.writeFileSync(dosya, JSON.stringify(veri))
    assert.equal((await stok(GLUKOFEN, 'Istanbul')).govde.eczaneler[0].adet, 2)
  })

  it('korelasyon kimligi brokerdan eczane servisine aktarilir', async () => {
    const yanit = await fetch(`${s.taban}/stok?barkod=${GLUKOFEN}&il=Istanbul`, { headers: { 'X-Correlation-Id': 'zincir-42' } })
    assert.equal(yanit.headers.get('x-correlation-id'), 'zincir-42')
    assert.equal(eczaneler.get('ECZ-34-001').gelenler.some((g) => g.korelasyonId === 'zincir-42' && g.yol === '/soap'), true)
  })

  it('SOAP StokSorgula ve MuadilOner da uzak stokla calisir', async () => {
    const { durum, xml } = await soapCagir(s.taban, 'StokSorgula', { barkod: GLUKOFEN, il: 'Ankara' })
    assert.equal(durum, 200)
    assert.equal(etiket(xml, 'adet'), '0')
    const muadil = await fetch(`${s.taban}/muadil?barkod=${GLIFOR}&il=Ankara`)
    assert.equal(muadil.status, 200)
  })

  it('bir eczane kapaliyken arama devam eder: kapali eczane sonuctan duser ve loglanir', async () => {
    await eczaneKapat('ECZ-06-001')
    const ankara = await stok(GLIFOR, 'Ankara')
    assert.equal(ankara.durum, 200)
    assert.deepEqual(ankara.govde.eczaneler, [])
    const atlanan = kayitliLog.find((k) => k.olay === 'eczane_atlandi')
    assert.equal(atlanan.eczaneKodu, 'ECZ-06-001')
    // diger iller etkilenmez
    const izmir = await stok(GLIFOR, 'Izmir')
    assert.equal(izmir.durum, 200)
    assert.equal(izmir.govde.eczaneler[0].adet, 1)
  })

  it('MuadilOner da kapali eczaneyi atlar, hata vermez', async () => {
    await eczaneKapat('ECZ-34-001')
    const yanit = await fetch(`${s.taban}/muadil?barkod=${GLIFOR}&il=Istanbul`)
    assert.equal(yanit.status, 200)
    for (const m of (await yanit.json()).muadiller) assert.deepEqual(m.eczaneler, [])
  })

  it('ayni ilde bir eczane kapaliyken digerinin stogu doner (kaynak seviyesi)', async () => {
    await eczaneKapat('ECZ-34-002')
    const sonuc = await kaynak.stoklar([GLUKOFEN, GLIFOR], ['ECZ-34-001', 'ECZ-34-002'], { il: 'Istanbul' })
    assert.deepEqual(sonuc, { [GLUKOFEN]: { 'ECZ-34-001': 6 }, [GLIFOR]: { 'ECZ-34-001': 0 } })
  })

  it('yanit vermeyen eczane zaman asimiyla atlanir, arama beklemez', async () => {
    const takili = http.createServer(() => {}) // baglanir ama hic yanit vermez
    const port = await dinle(takili)
    try {
      defter.yayinla({ eczaneKodu: 'ECZ-06-001', il: 'Ankara', ilce: 'Çankaya', adres: `http://127.0.0.1:${port}/soap` })
      const bas = Date.now()
      const { durum, govde } = await stok(GLIFOR, 'Ankara')
      assert.equal(durum, 200)
      assert.deepEqual(govde.eczaneler, [])
      assert.ok(Date.now() - bas < 3000, 'zaman asimi (500 ms) isledi')
      assert.equal(kayitliLog.some((k) => k.olay === 'eczane_atlandi' && k.eczaneKodu === 'ECZ-06-001'), true)
    } finally {
      await kapat(takili)
    }
  })

  it('kontrata uymayan eczane yaniti (yanlis eczane/gecersiz adet) eczaneyi atlatir', async () => {
    const sahte = http.createServer((req, yanit) => {
      req.resume()
      yanit.writeHead(200, { 'Content-Type': 'text/xml' })
      yanit.end('<soap:Envelope xmlns:soap="x"><soap:Body><StokSorgulaResponse><eczaneKodu>ECZ-99-999</eczaneKodu><barkod>1</barkod><adet>-5</adet></StokSorgulaResponse></soap:Body></soap:Envelope>')
    })
    const port = await dinle(sahte)
    try {
      defter.yayinla({ eczaneKodu: 'ECZ-06-001', il: 'Ankara', ilce: 'Çankaya', adres: `http://127.0.0.1:${port}/soap` })
      const { govde } = await stok(GLIFOR, 'Ankara')
      assert.deepEqual(govde.eczaneler, [])
    } finally {
      await kapat(sahte)
    }
  })

  it('suresi dolan kayit aramadan duser (eczaneye hic sorulmaz)', async () => {
    const oncesi = eczaneler.get('ECZ-35-001').gelenler.length
    saat.an += 10000
    const { govde } = await stok(GLIFOR, 'Izmir')
    assert.deepEqual(govde.eczaneler, [])
    assert.equal(eczaneler.get('ECZ-35-001').gelenler.length, oncesi)
    // eczane canlilik bildirince (yeniden yayinlayinca) geri gelir
    await eczaneler.get('ECZ-35-001').yayin.tur()
    assert.equal((await stok(GLIFOR, 'Izmir')).govde.eczaneler[0].adet, 1)
  })

  it('hicbir eczaneye ulasilamazsa talep kaydedilmez (stok yok bilgisi gercek degil)', async () => {
    await eczaneKapat('ECZ-34-001')
    const { durum, govde } = await stok(GLUKOFEN, 'Istanbul', '&ilce=Kadikoy')
    assert.equal(durum, 200)
    assert.deepEqual(govde.eczaneler, [])
    assert.equal(s.depo.talepSayisi(), 0)
  })

  it('kayit defterine ulasilamazsa arama 503 ECZANE_ERISILEMEZ doner', async () => {
    await kapat(kayitSunucu)
    const { durum, govde } = await stok(GLUKOFEN, 'Istanbul')
    assert.equal(durum, 503)
    assert.equal(govde.kod, 'ECZANE_ERISILEMEZ')
    const soap = await soapCagir(s.taban, 'StokSorgula', { barkod: GLUKOFEN, il: 'Istanbul' })
    assert.equal(etiket(soap.xml, 'kod'), 'ECZANE_ERISILEMEZ')
    assert.equal(etiket(soap.xml, 'faultcode'), 'soap:Server')
    kayitSunucu = http.createServer().listen(0) // afterEach kapatabilsin
  })

  describe('ayirtma', () => {
    const ayirt = (govde) =>
      fetch(`${s.taban}/ayirt`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...kimlikBasligi(AYSE) }, body: JSON.stringify(govde) })

    it('stok eczane servisinden dogrulanir: yeterliyse ayirtma acilir, degilse STOK_YOK', async () => {
      const basarili = await ayirt({ barkod: GLUKOFEN, eczaneKodu: 'ECZ-34-001', adet: 6 })
      assert.equal(basarili.status, 201)
      assert.equal((await basarili.json()).durum, 'BEKLIYOR')
      const fazla = await ayirt({ barkod: GLUKOFEN, eczaneKodu: 'ECZ-34-001', adet: 1 }) // 6 stok, 6 ayirtilmis
      assert.equal(fazla.status, 409)
      assert.equal((await fazla.json()).kod, 'STOK_YOK')
      // ayirilan adet aramada dusulur
      assert.equal((await stok(GLUKOFEN, 'Istanbul')).govde.eczaneler[0].adet, 0)
    })

    it('hedef eczane servisi kapaliysa 503 ECZANE_ERISILEMEZ doner, STOK_YOK degil; ayirtma acilmaz', async () => {
      await eczaneKapat('ECZ-34-001')
      const yanit = await ayirt({ barkod: GLUKOFEN, eczaneKodu: 'ECZ-34-001', adet: 1 })
      assert.equal(yanit.status, 503)
      const govde = await yanit.json()
      assert.equal(govde.kod, 'ECZANE_ERISILEMEZ')
      assert.ok(!govde.mesaj.includes('127.0.0.1'), 'ic adres sizdirilmaz')
      assert.equal(kayitliLog.some((k) => k.olay === 'eczane_erisilemez' && k.eczaneKodu === 'ECZ-34-001'), true)
      // eczane geri gelince (yeni servis ayni kodla yayinlayinca) ayirtma acilir: kapali donemde kayit olusmadi
      await eczaneBaslat(ECZANELER[0])
      const tekrar = await ayirt({ barkod: GLUKOFEN, eczaneKodu: 'ECZ-34-001', adet: 6 })
      assert.equal(tekrar.status, 201)
    })

    it('SOAP Ayirt hedef eczane kapaliyken soap:Server faultu (ECZANE_ERISILEMEZ) doner', async () => {
      await eczaneKapat('ECZ-34-001')
      const { durum, xml } = await soapCagir(s.taban, 'Ayirt', { barkod: GLUKOFEN, eczaneKodu: 'ECZ-34-001', adet: 1 })
      assert.equal(durum, 500)
      assert.equal(etiket(xml, 'faultcode'), 'soap:Server')
      assert.equal(etiket(xml, 'kod'), 'ECZANE_ERISILEMEZ')
    })

    it('kayit defterinde olmayan (suresi dolmus) eczane icin de ECZANE_ERISILEMEZ doner', async () => {
      saat.an += 10000
      const yanit = await ayirt({ barkod: GLUKOFEN, eczaneKodu: 'ECZ-34-001', adet: 1 })
      assert.equal(yanit.status, 503)
      assert.equal((await yanit.json()).kod, 'ECZANE_ERISILEMEZ')
    })

    it('olmayan eczane kodu once ECZANE_BULUNAMADI (404) doner; eczane servisine sorulmaz', async () => {
      const yanit = await ayirt({ barkod: GLUKOFEN, eczaneKodu: 'ECZ-99-999', adet: 1 })
      assert.equal(yanit.status, 404)
    })
  })
})
