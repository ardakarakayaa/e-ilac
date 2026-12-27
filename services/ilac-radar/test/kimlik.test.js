// Kimlik ve yetki kurallari (sahte depo; DB'li karsiligi db.test.js'de).
// Kullanici kimligi YALNIZ gateway'in ekledigi X-Kullanici-Id basligindan okunur (JWT sub = KullaniciId).
import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { ADMIN, AYSE, DOKTOR, ECZACI1, ELIF, GLIFOR, MEHMET, PAROL, etiket, kimlikBasligi, soapCagir, sunucuBaslat } from './yardimci.js'

describe('Kimlik ve yetki', () => {
  let s
  beforeEach(async () => { s = await sunucuBaslat() })
  afterEach(() => s.kapat())

  const rest = async (yol, { kimlik = AYSE, ...ayar } = {}) => {
    const yanit = await fetch(`${s.taban}${yol}`, { ...ayar, headers: { ...kimlikBasligi(kimlik), ...ayar.headers } })
    return { durum: yanit.status, govde: await yanit.json() }
  }
  const ayirt = (govde, kimlik) => rest('/ayirt', { method: 'POST', body: JSON.stringify({ barkod: GLIFOR, eczaneKodu: 'ECZ-06-001', ...govde }), kimlik })
  const iptal = (kod, hastaId, kimlik) => rest(`/ayirt/${kod}/iptal`, { method: 'POST', body: JSON.stringify({ hastaId }), kimlik })
  const durum = (kod, hastaId, kimlik) => rest(`/ayirt/${kod}${hastaId ? `?hastaId=${hastaId}` : ''}`, { kimlik })
  const soap = (islem, alanlar, kimlik) => soapCagir(s.taban, islem, { barkod: GLIFOR, eczaneKodu: 'ECZ-06-001', ...alanlar }, kimlik)

  describe('kendi adina islem', () => {
    it('REST: hastaId verilmeden veya kendi hastaId ile ayirt, durum ve iptal calisir', async () => {
      const bos = await ayirt({})
      assert.equal(bos.durum, 201)
      assert.equal((await durum(bos.govde.ayirtmaKodu)).govde.durum, 'BEKLIYOR')
      assert.equal((await iptal(bos.govde.ayirtmaKodu)).govde.durum, 'IPTAL')
      const acik = await ayirt({ hastaId: 1 })
      assert.equal(acik.durum, 201)
      assert.equal((await durum(acik.govde.ayirtmaKodu, 1)).durum, 200)
    })

    it('SOAP: hastaId verilmeden ve kendi hastaId ile calisir', async () => {
      const bos = await soap('Ayirt', {})
      assert.equal(bos.durum, 200)
      const kod = etiket(bos.xml, 'ayirtmaKodu')
      assert.equal(etiket((await soap('AyirtmaDurum', { ayirtmaKodu: kod })).xml, 'durum'), 'BEKLIYOR')
      assert.equal(etiket((await soap('AyirtmaIptal', { ayirtmaKodu: kod, hastaId: 1 })).xml, 'durum'), 'IPTAL')
    })
  })

  describe('baska hasta adina islem', () => {
    it('REST: yakin olmayan 403 YETKISIZ_ISLEM alir (ayirt, durum, iptal)', async () => {
      const acilan = await ayirt({ hastaId: 1 })
      for (const sonuc of [
        await ayirt({ hastaId: 1 }, ELIF),
        await ayirt({ hastaId: 2 }),
        await durum(acilan.govde.ayirtmaKodu, 1, ELIF),
        await iptal(acilan.govde.ayirtmaKodu, 1, ELIF),
      ]) {
        assert.equal(sonuc.durum, 403)
        assert.equal(sonuc.govde.kod, 'YETKISIZ_ISLEM')
      }
      assert.equal((await durum(acilan.govde.ayirtmaKodu, 1)).govde.durum, 'BEKLIYOR') // reddedilen iptal etki etmedi
    })

    it('SOAP: yakin olmayan soap:Fault YETKISIZ_ISLEM alir', async () => {
      const yanit = await soap('Ayirt', { hastaId: 1 }, ELIF)
      assert.equal(yanit.durum, 500) // SOAP 1.1: soap:Fault her zaman HTTP 500; REST karsiligi 403
      assert.equal(etiket(yanit.xml, 'kod'), 'YETKISIZ_ISLEM')
      assert.match(yanit.xml, /faultcode>soap:Client</)
    })
  })

  describe('yakin olarak islem', () => {
    it('REST: yakin kendi hasta kaydiyla hastaId vermeden ayirir', async () => {
      const acilan = await ayirt({}, MEHMET)
      assert.equal(acilan.durum, 201)
      assert.equal((await durum(acilan.govde.ayirtmaKodu, 4, MEHMET)).govde.durum, 'BEKLIYOR')
      assert.equal((await iptal(acilan.govde.ayirtmaKodu, 4, MEHMET)).govde.durum, 'IPTAL')
    })

    it('REST: ilac ekleme yetkili yakin (Mehmet) Ayse adina ayirir, gorur ve iptal eder', async () => {
      const acilan = await ayirt({ hastaId: 1 }, MEHMET)
      assert.equal(acilan.durum, 201)
      assert.equal((await durum(acilan.govde.ayirtmaKodu, 1, MEHMET)).govde.durum, 'BEKLIYOR')
      assert.equal((await iptal(acilan.govde.ayirtmaKodu, 1, MEHMET)).govde.durum, 'IPTAL')
    })

    it('SOAP: yakin Ayse adina ayirir ve iptal eder', async () => {
      const acilan = await soap('Ayirt', { hastaId: 1 }, MEHMET)
      assert.equal(acilan.durum, 200)
      const kod = etiket(acilan.xml, 'ayirtmaKodu')
      assert.equal(etiket((await soap('AyirtmaIptal', { ayirtmaKodu: kod, hastaId: 1 }, MEHMET)).xml, 'durum'), 'IPTAL')
    })

    it('yakin yalniz iliski kurulu hastalar icin yetkilidir (Mehmet -> Hasta 2: 403)', async () => {
      assert.equal((await ayirt({ hastaId: 2 }, MEHMET)).durum, 403)
    })

    it('ilac ekleme bayragi olmayan yakin ayirt ve iptal edemez, durumu gorebilir', async () => {
      const ayse = await ayirt({ hastaId: 1 })
      s.depo.yakinAyarla(1, MEHMET, false)
      const reddedilen = await ayirt({ hastaId: 1 }, MEHMET)
      assert.equal(reddedilen.durum, 403)
      assert.equal(reddedilen.govde.kod, 'YETKISIZ_ISLEM')
      assert.equal((await iptal(ayse.govde.ayirtmaKodu, 1, MEHMET)).durum, 403)
      assert.equal(etiket((await soap('Ayirt', { hastaId: 1 }, MEHMET)).xml, 'kod'), 'YETKISIZ_ISLEM')
      assert.equal((await durum(ayse.govde.ayirtmaKodu, 1, MEHMET)).durum, 200)
    })

    it('yakin yetkili olsa da baska hastanin ayirtmasi AYIRTMA_BULUNAMADI (varlik sizmaz)', async () => {
      const ayse = await ayirt({ hastaId: 1 })
      s.depo.yakinAyarla(2, MEHMET, true) // Mehmet Hasta 2'nin de yakini olsun
      const sonuc = await durum(ayse.govde.ayirtmaKodu, 2, MEHMET)
      assert.equal(sonuc.durum, 404)
      assert.equal(sonuc.govde.kod, 'AYIRTMA_BULUNAMADI')
    })
  })

  describe('kimlik yok', () => {
    it('REST: baslik yoksa ayirt, durum ve iptal 401 KIMLIK_YOK doner', async () => {
      for (const sonuc of [await ayirt({ hastaId: 1 }, null), await durum('AYR-T0001', 1, null), await iptal('AYR-T0001', 1, null)]) {
        assert.equal(sonuc.durum, 401)
        assert.equal(sonuc.govde.kod, 'KIMLIK_YOK')
      }
    })

    it('SOAP: baslik yoksa soap:Fault KIMLIK_YOK doner', async () => {
      for (const islem of ['Ayirt', 'AyirtmaDurum', 'AyirtmaIptal']) {
        const yanit = await soap(islem, { ayirtmaKodu: 'AYR-T0001', hastaId: 1 }, null)
        assert.equal(yanit.durum, 500, islem) // SOAP 1.1: soap:Fault HTTP 500; REST karsiligi 401
        assert.equal(etiket(yanit.xml, 'kod'), 'KIMLIK_YOK', islem)
      }
    })

    it('gecersiz X-Kullanici-Id (rakam disi, 0, negatif, ondalik, cok uzun) kimlik sayilmaz', async () => {
      for (const deger of ['abc', '0', '-2', '2.5', '2 OR 1=1', '12345678901', '']) {
        const yanit = await fetch(`${s.taban}/ayirt`, { method: 'POST', headers: { 'X-Kullanici-Id': deger }, body: JSON.stringify({ barkod: GLIFOR, eczaneKodu: 'ECZ-06-001', hastaId: 1 }) })
        assert.equal(yanit.status, 401, `deger: "${deger}"`)
      }
    })

    it('kimlik gerektirmeyen uclar basliksiz calisir: stok, muadil, wsdl, saglik', async () => {
      for (const yol of [`/stok?barkod=${GLIFOR}&il=Ankara`, `/muadil?barkod=${PAROL}&il=Ankara`, '/saglik']) {
        assert.equal((await rest(yol, { kimlik: null })).durum, 200, yol)
      }
      assert.equal((await fetch(`${s.taban}/wsdl`)).status, 200)
      assert.equal((await soap('StokSorgula', { barkod: GLIFOR, il: 'Ankara' }, null)).durum, 200)
    })

    it('talep haritasi kimlik ister; hasta 403, eczaci ve ADMIN 200', async () => {
      assert.equal((await rest('/talep-haritasi?il=Istanbul', { kimlik: null })).durum, 401)
      assert.equal((await rest('/talep-haritasi?il=Istanbul', { kimlik: AYSE, headers: { 'X-Kullanici-Rol': 'HASTA' } })).durum, 403)
      assert.equal((await rest('/talep-haritasi?il=Manisa', { kimlik: ECZACI1, headers: { 'X-Kullanici-Rol': 'ECZACI' } })).durum, 200)
      assert.equal((await rest('/talep-haritasi?il=Istanbul', { kimlik: ADMIN, headers: { 'X-Kullanici-Rol': 'ADMIN' } })).durum, 200)
    })
  })

  describe('diger roller', () => {
    it('doktor kendi adina ve recete yazdigi hasta adina ayirt eder; ilgisiz hasta 403', async () => {
      const kendi = await ayirt({}, DOKTOR)
      assert.equal(kendi.durum, 201)
      assert.equal((await ayirt({ hastaId: 1 }, DOKTOR)).durum, 201)
      assert.equal((await ayirt({ hastaId: 3 }, DOKTOR)).durum, 201)
      assert.equal((await ayirt({ hastaId: 2 }, DOKTOR)).durum, 403)
    })

    it('ADMIN herhangi bir hasta adina ayirabilir; olmayan hasta 404 HASTA_BULUNAMADI', async () => {
      assert.equal((await ayirt({ hastaId: 2 }, ADMIN)).durum, 201)
      assert.equal((await ayirt({ hastaId: 99 }, ADMIN)).govde.kod, 'HASTA_BULUNAMADI')
    })
  })
})
