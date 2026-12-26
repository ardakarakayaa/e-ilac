// Eczaci onayi ve teslim akisi (sahte depo; veritabani gerekmez). Gercek DB davranisi: test/eczaci-db.test.js.
// Sahte depo, dbo.EczaneCalisan ornek verisini taklit eder (database/18_ilacradar_eczane.sql):
// eczaci@eilac.local (6) ECZ-45-001'de aktif, ECZ-45-002'de pasif; eczaci2@eilac.local (7) ECZ-45-001'de aktif.
import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { ADMIN, AYSE, DOKTOR, ECZACI1, ECZACI2, ELIF, GLIFOR, GLUKOFEN, PAROL, etiket, kimlikBasligi, soapCagir, sunucuBaslat } from './yardimci.js'

const DELIX = '8699540090019' // ECZ-45-001'de 4, ECZ-45-002'de 2 adet (data/stoklar.json)

describe('Eczaci onayi ve teslim', () => {
  let s
  beforeEach(async () => { s = await sunucuBaslat() })
  afterEach(() => s.kapat())

  const cagir = async (metot, yol, kimlik, rol, govde) => {
    const yanit = await fetch(`${s.taban}${yol}`, {
      method: metot,
      headers: { ...kimlikBasligi(kimlik, rol), ...(govde ? { 'Content-Type': 'application/json' } : {}) },
      body: govde ? JSON.stringify(govde) : undefined,
    })
    return { durum: yanit.status, govde: await yanit.json() }
  }
  const eczaci = (metot, yol, kimlik = ECZACI1) => cagir(metot, yol, kimlik, 'ECZACI')
  const ayirt = async (eczaneKodu = 'ECZ-45-001', barkod = DELIX) => {
    const { durum, govde } = await cagir('POST', '/ayirt', AYSE, 'HASTA', { barkod, eczaneKodu, adet: 1 })
    assert.equal(durum, 201)
    return govde.ayirtmaKodu
  }
  const onayla = (kod, kimlik) => eczaci('POST', `/ayirt/${kod}/onayla`, kimlik)
  const reddet = (kod, kimlik) => eczaci('POST', `/ayirt/${kod}/reddet`, kimlik)
  const teslim = (kod, kimlik) => eczaci('POST', `/ayirt/${kod}/teslim`, kimlik)

  describe('yetkili eczaci kendi eczanesinde', () => {
    it('onaylar ve teslim eder (BEKLIYOR -> ONAYLANDI -> TESLIM_EDILDI)', async () => {
      const kod = await ayirt()
      assert.deepEqual((await onayla(kod)).govde, { ayirtmaKodu: kod, durum: 'ONAYLANDI' })
      assert.equal(s.depo.ayirtmaDurumuOku(kod), 'ONAYLANDI')
      const sonuc = await teslim(kod)
      assert.equal(sonuc.durum, 200)
      assert.deepEqual(sonuc.govde, { ayirtmaKodu: kod, durum: 'TESLIM_EDILDI', stokHareketiYazildi: false })
      // hasta kendi ayirtmasinin son durumunu gorur
      assert.equal((await cagir('GET', `/ayirt/${kod}`, AYSE, 'HASTA')).govde.durum, 'TESLIM_EDILDI')
      const stok = await cagir('GET', `/stok?barkod=${DELIX}&il=Manisa`, null)
      assert.equal(stok.govde.eczaneler.find((e) => e.eczaneKodu === 'ECZ-45-001').adet, 3)
    })

    it('ayni eczanedeki ikinci eczaci da islem yapabilir', async () => {
      const kod = await ayirt()
      assert.equal((await onayla(kod, ECZACI2)).durum, 200)
    })

    it('reddeder: BEKLIYOR ve ONAYLANDI ayirtma IPTAL olur, stok serbest kalir', async () => {
      const a = await ayirt()
      assert.deepEqual((await reddet(a)).govde, { ayirtmaKodu: a, durum: 'IPTAL' })
      const b = await ayirt()
      await onayla(b)
      assert.equal((await reddet(b)).govde.durum, 'IPTAL')
      const stok = await cagir('GET', `/stok?barkod=${DELIX}&il=Manisa`, null)
      assert.equal(stok.govde.eczaneler.find((e) => e.eczaneKodu === 'ECZ-45-001').adet, 4)
    })

    it('EczaneAyirtmalari yalniz kendi eczanesinin acik ayirtmalarini listeler', async () => {
      const acik = await ayirt()
      const onayli = await ayirt()
      await onayla(onayli)
      const teslimEdilen = await ayirt()
      await onayla(teslimEdilen)
      await teslim(teslimEdilen)
      const iptal = await ayirt()
      await reddet(iptal)
      const baska = await ayirt('ECZ-45-002')
      const { durum, govde } = await eczaci('GET', '/eczane/ayirtmalar')
      assert.equal(durum, 200)
      assert.deepEqual(govde.ayirtmalar.map((a) => a.ayirtmaKodu).sort(), [acik, onayli].sort())
      assert.equal(govde.ayirtmalar.every((a) => a.eczaneKodu === 'ECZ-45-001' && a.barkod === DELIX && a.ilacAd === 'Delix 5 mg' && a.hastaAdSoyad === 'Ayşe Yılmaz'), true)
      assert.equal(govde.ayirtmalar.find((a) => a.ayirtmaKodu === onayli).durum, 'ONAYLANDI')
      assert.equal(govde.ayirtmalar.some((a) => a.ayirtmaKodu === baska), false)
    })

    it('listeyi bitis zamanina gore artan sirada verir', async () => {
      const ilk = await ayirt()
      s.depo.saatiIlerlet(5)
      const ikinci = await ayirt()
      assert.deepEqual((await eczaci('GET', '/eczane/ayirtmalar')).govde.ayirtmalar.map((a) => a.ayirtmaKodu), [ilk, ikinci])
    })
  })

  describe('teslimde stok defteri', () => {
    it('ayirtma recete kalemine bagliysa hastanin defterine ALIM yazilir', async () => {
      const kod = await ayirt()
      s.depo.ayirtmaReceteyeBagla(kod, 2)
      await onayla(kod)
      const sonuc = await teslim(kod)
      assert.deepEqual(sonuc.govde, { ayirtmaKodu: kod, durum: 'TESLIM_EDILDI', stokHareketiYazildi: true })
      assert.deepEqual(s.depo.stokHareketleri(), [{ receteKalemId: 2, hareketTipi: 'ALIM', miktar: 1, eczaneKodu: 'ECZ-45-001', ayirtmaKodu: kod }])
    })

    it('bagli degilse yalniz durum degisir, hareket yazilmaz', async () => {
      const kod = await ayirt()
      await onayla(kod)
      await teslim(kod)
      assert.deepEqual(s.depo.stokHareketleri(), [])
    })

    it('teslim reddedilirse (yanlis sira) hareket yazilmaz', async () => {
      const kod = await ayirt()
      s.depo.ayirtmaReceteyeBagla(kod, 2)
      assert.equal((await teslim(kod)).durum, 409) // BEKLIYOR: once onay gerekir
      assert.deepEqual(s.depo.stokHareketleri(), [])
    })
  })

  describe('yetki', () => {
    it('baska eczanenin ayirtmasi icin 403 YETKISIZ_ISLEM (onay, red, teslim)', async () => {
      const kod = await ayirt('ECZ-45-002')
      for (const islem of [onayla, reddet, teslim]) {
        const sonuc = await islem(kod, ECZACI2) // eczaci2'nin ECZ-45-002 kaydi hic yok
        assert.equal(sonuc.durum, 403)
        assert.equal(sonuc.govde.kod, 'YETKISIZ_ISLEM')
      }
      assert.equal(s.depo.ayirtmaDurumuOku(kod), 'BEKLIYOR')
    })

    it('pasif (gecmis) kaydi olan eczane icin 403: eczaci@ ECZ-45-002 ayirtmasina yetkisiz', async () => {
      const kod = await ayirt('ECZ-45-002')
      const sonuc = await onayla(kod, ECZACI1)
      assert.equal(sonuc.durum, 403)
      assert.equal(sonuc.govde.kod, 'YETKISIZ_ISLEM')
      assert.equal(s.depo.ayirtmaDurumuOku(kod), 'BEKLIYOR')
    })

    it('hasta, yakin ve doktor rolu 403; ayirtmanin sahibi hasta bile onaylayamaz', async () => {
      const kod = await ayirt()
      for (const [kimlik, rol] of [[AYSE, 'HASTA'], [ELIF, 'YAKIN'], [DOKTOR, 'DOKTOR'], [ECZACI1, 'HASTA'], [ECZACI1, null]]) {
        for (const yol of [`/ayirt/${kod}/onayla`, `/ayirt/${kod}/reddet`, `/ayirt/${kod}/teslim`]) {
          const sonuc = await cagir('POST', yol, kimlik, rol)
          assert.equal(sonuc.durum, 403, `${kimlik}/${rol} ${yol}`)
          assert.equal(sonuc.govde.kod, 'YETKISIZ_ISLEM')
        }
        assert.equal((await cagir('GET', '/eczane/ayirtmalar', kimlik, rol)).durum, 403)
      }
      assert.equal(s.depo.ayirtmaDurumuOku(kod), 'BEKLIYOR')
    })

    it('ECZACI rolu basligi olsa bile DB kaydi olmayan kullanici (hasta kullanicisi) 403 alir', async () => {
      const kod = await ayirt()
      assert.equal((await cagir('POST', `/ayirt/${kod}/onayla`, AYSE, 'ECZACI')).durum, 403)
      assert.deepEqual((await cagir('GET', '/eczane/ayirtmalar', AYSE, 'ECZACI')).govde.ayirtmalar, [])
    })

    it('kimlik yoksa 401 KIMLIK_YOK', async () => {
      const kod = await ayirt()
      const sonuc = await cagir('POST', `/ayirt/${kod}/onayla`, null, 'ECZACI')
      assert.equal(sonuc.durum, 401)
      assert.equal(sonuc.govde.kod, 'KIMLIK_YOK')
      assert.equal((await cagir('GET', '/eczane/ayirtmalar', null)).durum, 401)
    })
  })

  describe('durum gecisleri', () => {
    it('yanlis sirada 409 AYIRTMA_DURUMU_UYGUN_DEGIL', async () => {
      const kod = await ayirt()
      assert.equal((await teslim(kod)).govde.kod, 'AYIRTMA_DURUMU_UYGUN_DEGIL') // BEKLIYOR -> teslim yok
      await onayla(kod)
      assert.equal((await onayla(kod)).durum, 409) // ONAYLANDI -> onayla yok
      await teslim(kod)
      for (const islem of [onayla, reddet, teslim]) {
        const sonuc = await islem(kod) // TESLIM_EDILDI sondur
        assert.equal(sonuc.durum, 409)
        assert.match(sonuc.govde.mesaj, /TESLIM_EDILDI/)
      }
    })

    it('reddedilmis (IPTAL) ayirtma onaylanamaz ve teslim edilemez', async () => {
      const kod = await ayirt()
      await reddet(kod)
      assert.equal((await onayla(kod)).durum, 409)
      assert.equal((await teslim(kod)).durum, 409)
    })

    it('hastanin iptal ettigi ayirtma onaylanamaz', async () => {
      const kod = await ayirt()
      await cagir('POST', `/ayirt/${kod}/iptal`, AYSE, 'HASTA', {})
      assert.equal((await onayla(kod)).durum, 409)
    })

    it('suresi dolmus ayirtma onaylanamaz', async () => {
      const kod = await ayirt()
      s.depo.saatiIlerlet(61)
      const sonuc = await onayla(kod)
      assert.equal(sonuc.durum, 409)
      assert.match(sonuc.govde.mesaj, /SURESI_DOLDU/)
      assert.equal(s.depo.ayirtmaDurumuOku(kod), 'SURESI_DOLDU')
    })

    it('onayli ama suresi dolmus ayirtma teslim edilemez ve stok hareketi yazilmaz', async () => {
      const kod = await ayirt()
      s.depo.ayirtmaReceteyeBagla(kod, 2)
      await onayla(kod)
      s.depo.saatiIlerlet(61)
      assert.equal((await teslim(kod)).durum, 409)
      assert.equal((await reddet(kod)).durum, 409)
      assert.equal(s.depo.ayirtmaDurumuOku(kod), 'SURESI_DOLDU')
      assert.deepEqual(s.depo.stokHareketleri(), [])
    })

    it('suresi dolan ayirtma eczaci listesinde gorunmez', async () => {
      await ayirt()
      s.depo.saatiIlerlet(61)
      assert.deepEqual((await eczaci('GET', '/eczane/ayirtmalar')).govde.ayirtmalar, [])
    })
  })

  describe('girdi dogrulama ve rota', () => {
    it('gecersiz kod 400, olmayan ayirtma 404', async () => {
      assert.equal((await onayla('abc')).durum, 400)
      const yok = await onayla('AYR-YOKYOK')
      assert.equal(yok.durum, 404)
      assert.equal(yok.govde.kod, 'AYIRTMA_BULUNAMADI')
    })

    it('uclar yanlis metotla 405 doner', async () => {
      const kod = await ayirt()
      const yanit = await fetch(`${s.taban}/ayirt/${kod}/onayla`, { headers: kimlikBasligi(ECZACI1, 'ECZACI') })
      assert.equal(yanit.status, 405)
      assert.equal(yanit.headers.get('allow'), 'POST')
    })
  })

  describe('SOAP', () => {
    const soap = (islem, alanlar, kimlik = ECZACI1, rol = 'ECZACI') => soapCagir(s.taban, islem, alanlar, kimlik, rol)

    it('EczaneAyirtmalari, AyirtmaOnayla ve AyirtmaTeslimEt complexType yanitlari doner', async () => {
      const kod = await ayirt()
      const liste = await soap('EczaneAyirtmalari', {})
      assert.equal(liste.durum, 200)
      assert.match(liste.xml, /<ayirtmalar><ayirtma>/)
      assert.equal(etiket(liste.xml, 'ayirtmaKodu'), kod)
      assert.equal(etiket(liste.xml, 'ilacAd'), 'Delix 5 mg')
      assert.equal(etiket(liste.xml, 'hastaAdSoyad'), 'Ayşe Yılmaz')
      const onay = await soap('AyirtmaOnayla', { ayirtmaKodu: kod })
      assert.equal(onay.durum, 200)
      assert.equal(etiket(onay.xml, 'durum'), 'ONAYLANDI')
      const bitti = await soap('AyirtmaTeslimEt', { ayirtmaKodu: kod })
      assert.equal(etiket(bitti.xml, 'durum'), 'TESLIM_EDILDI')
      assert.equal(etiket(bitti.xml, 'stokHareketiYazildi'), 'false')
    })

    it('AyirtmaReddet IPTAL doner; bos EczaneAyirtmalari bos liste doner', async () => {
      const kod = await ayirt()
      assert.equal(etiket((await soap('AyirtmaReddet', { ayirtmaKodu: kod })).xml, 'durum'), 'IPTAL')
      assert.match((await soap('EczaneAyirtmalari', {})).xml, /<ayirtmalar><\/ayirtmalar>/)
    })

    it('yetkisiz kullanici ve yanlis sira soap:Fault olarak doner', async () => {
      const kod = await ayirt('ECZ-45-002')
      const yetkisiz = await soap('AyirtmaOnayla', { ayirtmaKodu: kod }, ECZACI1)
      assert.equal(yetkisiz.durum, 500)
      assert.match(yetkisiz.xml, /<soap:Fault>/)
      assert.equal(etiket(yetkisiz.xml, 'kod'), 'YETKISIZ_ISLEM')
      const hasta = await soap('AyirtmaOnayla', { ayirtmaKodu: kod }, AYSE, 'HASTA')
      assert.equal(etiket(hasta.xml, 'kod'), 'YETKISIZ_ISLEM')
      const yanlisSira = await soap('AyirtmaTeslimEt', { ayirtmaKodu: await ayirt() })
      assert.equal(etiket(yanlisSira.xml, 'kod'), 'AYIRTMA_DURUMU_UYGUN_DEGIL')
    })
  })

  it('WSDL eczaci islemlerini yayinlar', async () => {
    const wsdl = await (await fetch(`${s.taban}/wsdl`)).text()
    for (const islem of ['AyirtmaOnayla', 'AyirtmaReddet', 'AyirtmaTeslimEt', 'EczaneAyirtmalari', 'EczaneStokOku', 'EczaneStokGuncelle']) {
      assert.match(wsdl, new RegExp(`<operation name="${islem}">`))
      assert.match(wsdl, new RegExp(`<xsd:element name="${islem}Response">`))
    }
  })
})

describe('Eczaci stok guncelleme', () => {
  let s
  beforeEach(async () => { s = await sunucuBaslat() })
  afterEach(() => s.kapat())

  const cagir = async (metot, yol, kimlik, rol, govde) => {
    const yanit = await fetch(`${s.taban}${yol}`, {
      method: metot,
      headers: { ...kimlikBasligi(kimlik, rol), ...(govde ? { 'Content-Type': 'application/json' } : {}) },
      body: govde ? JSON.stringify(govde) : undefined,
    })
    return { durum: yanit.status, govde: await yanit.json() }
  }

  it('eczaci adedi yazar; hasta stok sorgusunda yeni adedi gorur', async () => {
    const once = await cagir('GET', `/eczane/stok?barkod=${GLIFOR}`, ECZACI1, 'ECZACI')
    assert.equal(once.durum, 200)
    assert.equal(once.govde.eczaneKodu, 'ECZ-45-001')
    assert.equal(once.govde.adet, 0)
    const yaz = await cagir('POST', '/eczane/stok', ECZACI1, 'ECZACI', { barkod: GLIFOR, adet: 5 })
    assert.equal(yaz.durum, 200)
    assert.deepEqual(yaz.govde, { eczaneKodu: 'ECZ-45-001', barkod: GLIFOR, adet: 5 })
    const hasta = await cagir('GET', `/stok?barkod=${GLIFOR}&il=Manisa`, null)
    assert.equal(hasta.govde.eczaneler.find((e) => e.eczaneKodu === 'ECZ-45-001').adet, 5)
  })

  it('hasta stok yazamaz; baska eczane 403', async () => {
    const hasta = await cagir('POST', '/eczane/stok', AYSE, 'HASTA', { barkod: GLIFOR, adet: 3 })
    assert.equal(hasta.durum, 403)
    const baska = await cagir('POST', '/eczane/stok', ECZACI1, 'ECZACI', { barkod: GLIFOR, adet: 3, eczaneKodu: 'ECZ-45-002' })
    assert.equal(baska.durum, 403)
  })

  it('SOAP EczaneStokGuncelle ayni adedi yazar', async () => {
    const yanit = await soapCagir(s.taban, 'EczaneStokGuncelle', { barkod: GLIFOR, adet: 2 }, ECZACI1, 'ECZACI')
    assert.equal(yanit.durum, 200)
    assert.equal(etiket(yanit.xml, 'adet'), '2')
    const oku = await soapCagir(s.taban, 'EczaneStokOku', { barkod: GLIFOR }, ECZACI1, 'ECZACI')
    assert.equal(etiket(oku.xml, 'adet'), '2')
  })
})

describe('ADMIN eczane ve stok', () => {
  let s
  beforeEach(async () => { s = await sunucuBaslat() })
  afterEach(() => s.kapat())

  const cagir = async (metot, yol, kimlik, rol, govde) => {
    const yanit = await fetch(`${s.taban}${yol}`, {
      method: metot,
      headers: { ...kimlikBasligi(kimlik, rol), ...(govde ? { 'Content-Type': 'application/json' } : {}) },
      body: govde ? JSON.stringify(govde) : undefined,
    })
    return { durum: yanit.status, govde: await yanit.json() }
  }

  it('ADMIN eczane ekler, secer ve stok yazar; hasta ekleyemez', async () => {
    const hasta = await cagir('POST', '/eczaneler', AYSE, 'HASTA', { ad: 'Deneme Eczanesi', il: 'Manisa', ilce: 'Şehzadeler' })
    assert.equal(hasta.durum, 403)
    const ekle = await cagir('POST', '/eczaneler', ADMIN, 'ADMIN', { ad: 'Deneme Eczanesi', il: 'Manisa', ilce: 'Şehzadeler' })
    assert.equal(ekle.durum, 201)
    assert.match(ekle.govde.eczaneKodu, /^ECZ-45-\d{3}$/)
    const liste = await cagir('GET', '/eczaneler?il=Manisa', ADMIN, 'ADMIN')
    assert.equal(liste.durum, 200)
    assert.equal(liste.govde.eczaneler.some((e) => e.eczaneKodu === ekle.govde.eczaneKodu), true)
    const eczaciListe = await cagir('GET', '/eczaneler', ECZACI1, 'ECZACI')
    assert.equal(eczaciListe.durum, 200)
    assert.deepEqual(eczaciListe.govde.eczaneler.map((e) => e.eczaneKodu), ['ECZ-45-001'])
    const kodsuzAdmin = await cagir('GET', '/eczane/ayirtmalar', ADMIN, 'ADMIN')
    assert.equal(kodsuzAdmin.durum, 400)
    const adminKuyruk = await cagir('GET', '/eczane/ayirtmalar?eczaneKodu=ECZ-45-001', ADMIN, 'ADMIN')
    assert.equal(adminKuyruk.durum, 200)
    assert.equal(Array.isArray(adminKuyruk.govde.ayirtmalar), true)
    const kodsuz = await cagir('POST', '/eczane/stok', ADMIN, 'ADMIN', { barkod: PAROL, adet: 7 })
    assert.equal(kodsuz.durum, 400)
    const yaz = await cagir('POST', '/eczane/stok', ADMIN, 'ADMIN', { barkod: PAROL, adet: 7, eczaneKodu: ekle.govde.eczaneKodu })
    assert.equal(yaz.durum, 200)
    assert.deepEqual(yaz.govde, { eczaneKodu: ekle.govde.eczaneKodu, barkod: PAROL, adet: 7 })
    const oku = await cagir('GET', `/eczane/stok?barkod=${PAROL}&eczaneKodu=${ekle.govde.eczaneKodu}`, ADMIN, 'ADMIN')
    assert.equal(oku.govde.adet, 7)
  })
})

describe('Manisa ornek verisi', () => {
  let s
  beforeEach(async () => { s = await sunucuBaslat() })
  afterEach(() => s.kapat())
  const getir = async (yol) => (await fetch(`${s.taban}${yol}`)).json()

  it('ayni ilac bazi Manisa eczanelerinde var, bazilarinda yok', async () => {
    const { eczaneler } = await getir(`/stok?barkod=${PAROL}&il=Manisa`)
    assert.equal(eczaneler.length, 6)
    assert.equal(eczaneler.some((e) => e.adet > 0), true)
    assert.equal(eczaneler.some((e) => e.adet === 0), true)
  })

  it('Glifor Manisa\'da hicbir eczanede yok; muadili Glukofen bulunur', async () => {
    const { eczaneler } = await getir(`/stok?barkod=${GLIFOR}&il=Manisa`)
    assert.equal(eczaneler.length, 6)
    assert.equal(eczaneler.every((e) => e.adet === 0), true)
    const { muadiller } = await getir(`/muadil?barkod=${GLIFOR}&il=Manisa`)
    assert.equal(muadiller.find((m) => m.barkod === GLUKOFEN).eczaneler.length > 0, true)
  })
})
