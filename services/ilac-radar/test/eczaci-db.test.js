// Eczaci onayi veritabani testleri: EIlacDB'ye eilac_app ile baglanir; veritabani/18_ilacradar_eczane.sql
// (dbo.EczaneCalisan, dbo.fn_EczaciEczaneYetkisi) uygulanmamissa veya DB yoksa (ornegin CI) ATLANIR.
// Zorla atlamak icin: RADAR_DB_TEST=0.
//
// rol_uygulama DELETE yetkisi yoktur: ayirtmalar test sonunda IPTAL'e cekilir. Stok defterine yazilan ALIM hareketi
// silinemez; recete kalemi stogu ayni miktarda IADE ile geri alinir (defterde iki hareket kalir). Gelistirme DB'si icindir.
// Kullanicilar: Ayse(2)=Hasta 1; eczaci@eilac.local(6) ECZ-45-001'de aktif, ECZ-45-002'de pasif; eczaci2@eilac.local(7) ECZ-45-001'de aktif.
import assert from 'node:assert/strict'
import { after, afterEach, describe, it } from 'node:test'
import * as depo from '../src/veri/depo.js'
import { kapat, sorgu, sql } from '../src/veri/baglanti.js'
import { yerelStokYenile } from '../src/veri/stokKaynagi.js'
import { AYSE, ECZACI1, ECZACI2, etiket, kimlikBasligi, soapCagir, sunucuBaslat } from './yardimci.js'

const DELIX = '8699540090019' // Hasta 1'in ReceteKalemId = 2 kalemi (08_ornek_veri.sql); ECZ-45-001'de 4 adet

async function dbHazirMi() {
  if (process.env.RADAR_DB_TEST === '0') return false
  try {
    await depo.saglikKontrol()
    const [s] = await sorgu(`SELECT OBJECT_ID(N'dbo.fn_EczaciEczaneYetkisi') AS fn, OBJECT_ID(N'dbo.EczaneCalisan') AS tablo`)
    return Boolean(s.fn && s.tablo) && Boolean(await depo.eczaneBul('ECZ-45-001')) && Boolean(await depo.ilacBul(DELIX))
  } catch {
    return false
  }
}

const hazir = await dbHazirMi()
const atla = hazir ? false : 'veritabani yok veya 18_ilacradar_eczane.sql uygulanmamis (npm run db:guncelle)'
const acilanlar = []

describe('Eczaci onayi (MSSQL)', { skip: atla }, async () => {
  const s = hazir ? await sunucuBaslat(depo) : null
  // Her testten sonra acik ayirtmalar kapatilir: ECZ-45-001'de Delix stogu 4 adettir, birikirse sonraki testler STOK_YOK alir.
  const temizle = async () => {
    for (const kod of acilanlar.splice(0)) {
      await sorgu(`UPDATE dbo.IlacAyirtma SET Durum = 'IPTAL', ReceteKalemId = NULL WHERE AyirtmaKodu = @kod AND Durum IN ('BEKLIYOR','ONAYLANDI')`, {
        kod: [sql.VarChar(20), kod],
      })
    }
  }
  afterEach(async () => {
    await temizle()
    yerelStokYenile() // teslim eczane stogunu dusurur; sonraki testler ornek veriye doner
  })
  after(async () => {
    await temizle()
    await s?.kapat()
    await kapat()
  })

  const cagir = async (metot, yol, kimlik, rol, govde) => {
    const yanit = await fetch(`${s.taban}${yol}`, {
      method: metot,
      headers: { ...kimlikBasligi(kimlik, rol), ...(govde ? { 'Content-Type': 'application/json' } : {}) },
      body: govde ? JSON.stringify(govde) : undefined,
    })
    return { durum: yanit.status, govde: await yanit.json() }
  }
  const eczaci = (metot, yol, kimlik = ECZACI1) => cagir(metot, yol, kimlik, 'ECZACI')
  const ayirt = async (eczaneKodu = 'ECZ-45-001') => {
    const { durum, govde } = await cagir('POST', '/ayirt', AYSE, 'HASTA', { barkod: DELIX, eczaneKodu, adet: 1 })
    assert.equal(durum, 201, JSON.stringify(govde))
    acilanlar.push(govde.ayirtmaKodu)
    return govde.ayirtmaKodu
  }
  const durumOku = async (kod) => (await sorgu(`SELECT Durum AS durum FROM dbo.IlacAyirtma WHERE AyirtmaKodu = @kod`, { kod: [sql.VarChar(20), kod] }))[0].durum
  const kalanAdet = async () => Number((await sorgu(`SELECT KalanAdet AS adet FROM dbo.ReceteKalem WHERE ReceteKalemId = 2`))[0].adet)

  it('fn_EczaciEczaneYetkisi: aktif kayit 1, pasif ve kayitsiz 0, hasta rolu 0', async () => {
    const ecz = async (kod) => (await depo.eczaneBul(kod)) && (await sorgu(`SELECT EczaneId AS id FROM dbo.Eczane WHERE IlacRadarRefId = @k`, { k: [sql.VarChar(40), kod] }))[0].id
    const yetki = async (kullanici, kod) =>
      Boolean((await sorgu(`SELECT dbo.fn_EczaciEczaneYetkisi(@u, @e) AS izin`, { u: [sql.Int, kullanici], e: [sql.Int, await ecz(kod)] }))[0].izin)
    assert.equal(await yetki(ECZACI1, 'ECZ-45-001'), true)
    assert.equal(await yetki(ECZACI2, 'ECZ-45-001'), true)
    assert.equal(await yetki(ECZACI1, 'ECZ-45-002'), false) // pasif kayit
    assert.equal(await yetki(ECZACI2, 'ECZ-45-002'), false)
    assert.equal(await yetki(AYSE, 'ECZ-45-001'), false)
  })

  it('onay -> teslim: durumlar DB\'ye yazilir; recete kalemi bagli degilse stok defteri degismez', async () => {
    const kod = await ayirt()
    const once = await kalanAdet()
    assert.deepEqual((await eczaci('POST', `/ayirt/${kod}/onayla`)).govde, { ayirtmaKodu: kod, durum: 'ONAYLANDI' })
    assert.equal(await durumOku(kod), 'ONAYLANDI')
    const sonuc = await eczaci('POST', `/ayirt/${kod}/teslim`, ECZACI2) // ayni eczanenin ikinci eczacisi
    assert.deepEqual(sonuc.govde, { ayirtmaKodu: kod, durum: 'TESLIM_EDILDI', stokHareketiYazildi: false })
    assert.equal(await durumOku(kod), 'TESLIM_EDILDI')
    assert.equal(await kalanAdet(), once)
  })

  it('teslimde bagli recete kalemine ALIM hareketi yazilir (sp_IlacStokHareketKaydet), ayirtma TESLIM_EDILDI olur', async () => {
    const kod = await ayirt()
    await sorgu(`UPDATE dbo.IlacAyirtma SET ReceteKalemId = 2 WHERE AyirtmaKodu = @kod`, { kod: [sql.VarChar(20), kod] })
    const once = await kalanAdet()
    await eczaci('POST', `/ayirt/${kod}/onayla`)
    try {
      const sonuc = await eczaci('POST', `/ayirt/${kod}/teslim`)
      assert.deepEqual(sonuc.govde, { ayirtmaKodu: kod, durum: 'TESLIM_EDILDI', stokHareketiYazildi: true })
      assert.equal(await durumOku(kod), 'TESLIM_EDILDI')
      assert.equal(await kalanAdet(), once + 1)
      const [h] = await sorgu(
        `SELECT TOP 1 h.HareketTipi AS tip, h.Miktar AS miktar, h.OncekiStok AS onceki, h.SonrakiStok AS sonraki, e.IlacRadarRefId AS eczane
         FROM dbo.IlacStokHareket h JOIN dbo.IlacAyirtma a ON a.AyirtmaId = h.AyirtmaId LEFT JOIN dbo.Eczane e ON e.EczaneId = h.EczaneId
         WHERE a.AyirtmaKodu = @kod`,
        { kod: [sql.VarChar(20), kod] },
      )
      assert.deepEqual([h.tip, Number(h.miktar), Number(h.onceki), Number(h.sonraki), h.eczane], ['ALIM', 1, once, once + 1, 'ECZ-45-001'])
    } finally {
      // Defter degistirilemez; kalem stogu IADE ile eski haline getirilir.
      if ((await kalanAdet()) !== once) {
        await sorgu(`EXEC dbo.sp_IlacStokHareketKaydet @ReceteKalemId = 2, @HareketTipi = 'IADE', @Miktar = 1`)
      }
    }
    assert.equal(await kalanAdet(), once)
  })

  it('red: ONAYLANDI ayirtma IPTAL olur; sonra onay/teslim 409', async () => {
    const kod = await ayirt()
    await eczaci('POST', `/ayirt/${kod}/onayla`)
    assert.equal((await eczaci('POST', `/ayirt/${kod}/reddet`)).govde.durum, 'IPTAL')
    assert.equal(await durumOku(kod), 'IPTAL')
    for (const islem of ['onayla', 'teslim']) {
      const sonuc = await eczaci('POST', `/ayirt/${kod}/${islem}`)
      assert.equal(sonuc.durum, 409)
      assert.equal(sonuc.govde.kod, 'AYIRTMA_DURUMU_UYGUN_DEGIL')
    }
  })

  it('yanlis sirada teslim 409; durum degismez', async () => {
    const kod = await ayirt()
    assert.equal((await eczaci('POST', `/ayirt/${kod}/teslim`)).durum, 409)
    assert.equal(await durumOku(kod), 'BEKLIYOR')
    await eczaci('POST', `/ayirt/${kod}/onayla`)
    assert.equal((await eczaci('POST', `/ayirt/${kod}/onayla`)).durum, 409)
  })

  it('baska eczanenin ayirtmasi ve pasif kayitli eczane (ECZ-45-002) icin 403', async () => {
    const kod = await ayirt('ECZ-45-002')
    for (const [kimlik, islem] of [[ECZACI1, 'onayla'], [ECZACI2, 'onayla'], [ECZACI1, 'reddet'], [ECZACI1, 'teslim']]) {
      const sonuc = await eczaci('POST', `/ayirt/${kod}/${islem}`, kimlik)
      assert.equal(sonuc.durum, 403, `${kimlik} ${islem}`)
      assert.equal(sonuc.govde.kod, 'YETKISIZ_ISLEM')
    }
    assert.equal(await durumOku(kod), 'BEKLIYOR')
    const liste = (await eczaci('GET', '/eczane/ayirtmalar')).govde.ayirtmalar
    assert.equal(liste.some((a) => a.ayirtmaKodu === kod), false)
  })

  it('hasta rolu ve ECZACI rolu basligi tasiyan ama kaydi olmayan kullanici 403; kimlik yoksa 401', async () => {
    const kod = await ayirt()
    assert.equal((await cagir('POST', `/ayirt/${kod}/onayla`, AYSE, 'HASTA')).durum, 403)
    assert.equal((await cagir('POST', `/ayirt/${kod}/onayla`, AYSE, 'ECZACI')).durum, 403) // asil karar fonksiyondadir
    assert.equal((await cagir('POST', `/ayirt/${kod}/onayla`, null, 'ECZACI')).durum, 401)
    assert.equal(await durumOku(kod), 'BEKLIYOR')
  })

  it('suresi dolan ayirtma onaylanamaz ve teslim edilemez (SURESI_DOLDU)', async () => {
    const kod = await ayirt()
    // CK_IlacAyirtma_Sure: baslangic < bitis <= 60 dk; ikisini de gecmise cekerek sure dolumu benzetilir
    const gecmis = () => sorgu(
      `UPDATE dbo.IlacAyirtma SET BaslangicZamani = DATEADD(MINUTE, -30, SYSDATETIME()), BitisZamani = DATEADD(MINUTE, -1, SYSDATETIME()) WHERE AyirtmaKodu = @kod`,
      { kod: [sql.VarChar(20), kod] },
    )
    await gecmis()
    const onay = await eczaci('POST', `/ayirt/${kod}/onayla`)
    assert.equal(onay.durum, 409)
    assert.match(onay.govde.mesaj, /SURESI_DOLDU/)
    assert.equal(await durumOku(kod), 'SURESI_DOLDU')

    const onayli = await ayirt()
    await eczaci('POST', `/ayirt/${onayli}/onayla`)
    await sorgu(
      `UPDATE dbo.IlacAyirtma SET BaslangicZamani = DATEADD(MINUTE, -30, SYSDATETIME()), BitisZamani = DATEADD(MINUTE, -1, SYSDATETIME()) WHERE AyirtmaKodu = @kod`,
      { kod: [sql.VarChar(20), onayli] },
    )
    assert.equal((await eczaci('POST', `/ayirt/${onayli}/teslim`)).durum, 409)
    assert.equal(await durumOku(onayli), 'SURESI_DOLDU')
  })

  it('EczaneAyirtmalari: eczacinin eczanesindeki BEKLIYOR/ONAYLANDI ayirtmalar, baska eczane ve kapananlar yok', async () => {
    const acik = await ayirt()
    const onayli = await ayirt()
    await eczaci('POST', `/ayirt/${onayli}/onayla`)
    const iptal = await ayirt()
    await eczaci('POST', `/ayirt/${iptal}/reddet`)
    const baska = await ayirt('ECZ-45-002')
    const { durum, govde } = await eczaci('GET', '/eczane/ayirtmalar')
    assert.equal(durum, 200)
    const kodlar = govde.ayirtmalar.map((a) => a.ayirtmaKodu)
    assert.equal(kodlar.includes(acik) && kodlar.includes(onayli), true)
    assert.equal(kodlar.includes(iptal) || kodlar.includes(baska), false)
    assert.equal(govde.ayirtmalar.every((a) => a.eczaneKodu === 'ECZ-45-001' && ['BEKLIYOR', 'ONAYLANDI'].includes(a.durum)), true)
    const kayit = govde.ayirtmalar.find((a) => a.ayirtmaKodu === onayli)
    assert.deepEqual([kayit.barkod, kayit.ilacAd, kayit.adet, kayit.hastaId, kayit.hastaAdSoyad, kayit.durum], [DELIX, 'Delix 5 mg', 1, 1, 'Ayşe Yılmaz', 'ONAYLANDI'])
    assert.equal(kayit.kalanDakika > 0 && kayit.kalanDakika <= 60, true)
    assert.equal((await cagir('GET', '/eczane/ayirtmalar', AYSE, 'HASTA')).durum, 403)
  })

  it('SOAP EczaneAyirtmalari ve AyirtmaOnayla DB ile calisir', async () => {
    const kod = await ayirt()
    const liste = await soapCagir(s.taban, 'EczaneAyirtmalari', {}, ECZACI1, 'ECZACI')
    assert.equal(liste.durum, 200)
    assert.match(liste.xml, new RegExp(`<ayirtmaKodu>${kod}</ayirtmaKodu>`))
    const onay = await soapCagir(s.taban, 'AyirtmaOnayla', { ayirtmaKodu: kod }, ECZACI1, 'ECZACI')
    assert.equal(etiket(onay.xml, 'durum'), 'ONAYLANDI')
    const yetkisiz = await soapCagir(s.taban, 'AyirtmaReddet', { ayirtmaKodu: kod }, AYSE, 'HASTA')
    assert.equal(yetkisiz.durum, 500)
    assert.equal(etiket(yetkisiz.xml, 'kod'), 'YETKISIZ_ISLEM')
  })
})
