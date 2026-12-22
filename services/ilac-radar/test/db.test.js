// Veritabani testleri: EIlacDB'ye eilac_app login'i ile baglanir (MSSQL_* ortam degiskenleri veya kok .env).
// Veritabani yoksa/ulasilamiyorsa (ornegin CI) testler ATLANIR. Zorla atlamak icin: RADAR_DB_TEST=0.
//
// Not: rol_uygulama DELETE yetkisi yoktur, bu yuzden test verisi silinemez:
//   - ayirtmalar test sonunda IPTAL'e cekilir,
//   - talepler benzersiz ilce adiyla (TestIlce-...) kalir. Gelistirme veritabani icindir.
import assert from 'node:assert/strict'
import { after, describe, it } from 'node:test'
import * as depo from '../src/veri/depo.js'
import { kapat, sorgu, sql } from '../src/veri/baglanti.js'
import { sunucuBaslat, GLIFOR, GLUKOFEN, PAROL, CALPOL, kimlikBasligi, soapCagir } from './yardimci.js'

async function dbHazirMi() {
  if (process.env.RADAR_DB_TEST === '0') return false
  try {
    await depo.saglikKontrol()
    // Beklenen ornek veri (database/08_ornek_veri.sql) yoksa testler anlamsizdir
    return Boolean(await depo.eczaneBul('ECZ-06-001')) && Boolean(await depo.ilacBul(GLIFOR))
  } catch {
    return false
  }
}

const hazir = await dbHazirMi()
const atla = hazir ? false : 'veritabani yok veya ulasilamiyor (EIlacDB + eilac_app + TCP/IP gerekir)'
const acilanlar = []

describe('MSSQL depo ve uclar', { skip: atla }, async () => {
  const s = hazir ? await sunucuBaslat(depo) : null
  after(async () => {
    for (const kod of acilanlar) {
      await sorgu(`UPDATE dbo.IlacAyirtma SET Durum = 'IPTAL' WHERE AyirtmaKodu = @kod AND Durum IN ('BEKLIYOR','ONAYLANDI')`, {
        kod: [sql.VarChar(20), kod],
      })
    }
    await s?.kapat()
    await kapat()
  })

  const getir = async (yol, ayar = {}, kullaniciId) => {
    const yanit = await fetch(`${s.taban}${yol}`, { ...ayar, headers: { ...kimlikBasligi(kullaniciId), ...ayar.headers } })
    return { durum: yanit.status, govde: await yanit.json() }
  }
  const ayirt = async (govde) => {
    const sonuc = await getir('/ayirt', { method: 'POST', body: JSON.stringify(govde) })
    if (sonuc.durum === 201) acilanlar.push(sonuc.govde.ayirtmaKodu)
    return sonuc
  }
  const iptal = (kod, hastaId) => getir(`/ayirt/${kod}/iptal`, { method: 'POST', body: JSON.stringify({ hastaId }) })
  const ankaraGlifor = async () => (await getir(`/stok?barkod=${GLIFOR}&il=Ankara`)).govde.eczaneler[0].adet

  it('/saglik veritabani baglantisini dogrular', async () => {
    const { durum, govde } = await getir('/saglik')
    assert.equal(durum, 200)
    assert.equal(govde.veritabani, 'bagli')
  })

  it('ilac, eczane ve muadil dbo tablolarindan/fn_MuadilIlaclar dan gelir', async () => {
    const ilac = await depo.ilacBul(GLIFOR)
    assert.equal(ilac.etkenMadde, 'Metformin')
    // TİTCK kataloğu yüklüyken aynı etken maddeli başka ürünler de muadil listesine girer.
    assert.ok((await depo.muadilleriBul(ilac.ilacId)).some((m) => m.barkod === GLUKOFEN))
    const eczane = await depo.eczaneBul('ECZ-34-001')
    assert.equal(eczane.nobetciMi, true)
    assert.equal(eczane.guvenSkoru, 4.8)
    assert.equal((await depo.eczaneleriListele('Istanbul')).length, 1) // Istanbul = İstanbul
    assert.equal((await depo.ilacBul('00000000')), null)
  })

  it('GET /muadil Parol icin Calpol ve stoklu eczaneyi doner', async () => {
    const { govde } = await getir(`/muadil?barkod=${PAROL}&il=Ankara`)
    assert.equal(govde.muadiller[0].barkod, CALPOL)
    assert.equal(govde.muadiller[0].eczaneler[0].eczaneKodu, 'ECZ-06-001')
  })

  it('ayirtma DB\'ye BEKLIYOR olarak yazilir, 60 dk, stok azalir, iptalle geri gelir', async () => {
    const onceki = await ankaraGlifor()
    const { durum, govde } = await ayirt({ barkod: GLIFOR, eczaneKodu: 'ECZ-06-001', adet: 1, hastaId: 1 })
    assert.equal(durum, 201)
    assert.equal(govde.durum, 'BEKLIYOR')
    assert.match(govde.ayirtmaKodu, /^AYR-[0-9A-F]{8}$/)
    assert.equal(Date.parse(govde.bitisZamani) - Date.parse(govde.baslangicZamani), 60 * 60 * 1000)
    const satir = await sorgu(`SELECT Durum, DATEDIFF(MINUTE, BaslangicZamani, BitisZamani) AS dk FROM dbo.IlacAyirtma WHERE AyirtmaKodu = @k`, {
      k: [sql.VarChar(20), govde.ayirtmaKodu],
    })
    assert.deepEqual([satir[0].Durum, satir[0].dk], ['BEKLIYOR', 60])
    assert.equal(await ankaraGlifor(), onceki - 1)

    const durumSonucu = await getir(`/ayirt/${govde.ayirtmaKodu}?hastaId=1`)
    assert.equal(durumSonucu.govde.durum, 'BEKLIYOR')
    assert.ok(durumSonucu.govde.kalanDakika >= 58)
    assert.equal((await getir(`/ayirt/${govde.ayirtmaKodu}?hastaId=2`)).durum, 404)

    assert.equal((await iptal(govde.ayirtmaKodu, 2)).durum, 404)
    assert.equal((await iptal(govde.ayirtmaKodu, 1)).govde.durum, 'IPTAL')
    assert.equal((await iptal(govde.ayirtmaKodu, 1)).durum, 409)
    assert.equal(await ankaraGlifor(), onceki)
  })

  it('Ayse (kullanici 2) Elif adina (hastaId 2) ayirtma acamaz; kendi hastasi icin acabilir', async () => {
    const yetkisiz = await getir('/ayirt', { method: 'POST', body: JSON.stringify({ barkod: GLIFOR, eczaneKodu: 'ECZ-06-001', hastaId: 2 }) }, 2)
    assert.equal(yetkisiz.durum, 403)
    assert.equal(yetkisiz.govde.kod, 'YETKI_YOK')
    const kendi = await getir('/ayirt', { method: 'POST', body: JSON.stringify({ barkod: GLIFOR, eczaneKodu: 'ECZ-06-001', hastaId: 1 }) }, 2)
    assert.equal(kendi.durum, 201)
    acilanlar.push(kendi.govde.ayirtmaKodu)
    assert.equal((await iptal(kendi.govde.ayirtmaKodu, 1)).govde.durum, 'IPTAL')
  })

  it('yetersiz stok 409, bilinmeyen hasta 404, hastaId yok 400 doner', async () => {
    const onceki = await ankaraGlifor()
    assert.equal((await ayirt({ barkod: GLIFOR, eczaneKodu: 'ECZ-06-001', adet: onceki + 1, hastaId: 1 })).durum, 409)
    const hasta = await ayirt({ barkod: GLIFOR, eczaneKodu: 'ECZ-06-001', hastaId: 999999 })
    assert.equal(hasta.durum, 404)
    assert.equal(hasta.govde.kod, 'HASTA_BULUNAMADI')
    assert.equal((await ayirt({ barkod: GLIFOR, eczaneKodu: 'ECZ-06-001' })).durum, 400)
  })

  it('es zamanli iki ayirtma toplam stogu asamaz (kilitli kontrol)', async () => {
    const stok = await ankaraGlifor()
    assert.ok(stok >= 2, 'ornek stok en az 2 olmali')
    const adet = stok - 1 // iki istek birden sigmaz
    const sonuclar = await Promise.all([
      ayirt({ barkod: GLIFOR, eczaneKodu: 'ECZ-06-001', adet, hastaId: 1 }),
      ayirt({ barkod: GLIFOR, eczaneKodu: 'ECZ-06-001', adet, hastaId: 2 }),
    ])
    assert.deepEqual(sonuclar.map((r) => r.durum).sort(), [201, 409])
  })

  it('suresi dolan ayirtma SURESI_DOLDU olur ve stogu serbest birakir', async () => {
    const onceki = await ankaraGlifor()
    const { govde } = await ayirt({ barkod: GLIFOR, eczaneKodu: 'ECZ-06-001', adet: 1, hastaId: 1 })
    // Kontrole uygun sekilde gecmise cek (CK_IlacAyirtma_Sure: bitis - baslangic <= 60 dk)
    await sorgu(
      `UPDATE dbo.IlacAyirtma SET BaslangicZamani = DATEADD(MINUTE, -120, SYSDATETIME()), BitisZamani = DATEADD(MINUTE, -61, SYSDATETIME())
       WHERE AyirtmaKodu = @k`,
      { k: [sql.VarChar(20), govde.ayirtmaKodu] },
    )
    assert.equal(await ankaraGlifor(), onceki) // sorguda aktif sayilmaz
    const durum = await getir(`/ayirt/${govde.ayirtmaKodu}?hastaId=1`)
    assert.equal(durum.govde.durum, 'SURESI_DOLDU')
    assert.equal(durum.govde.kalanDakika, 0)
    assert.equal((await iptal(govde.ayirtmaKodu, 1)).durum, 409)
  })

  it('stoksuz arama ilce ile IlacTalep\'e yazilir ve talep haritasinda gorunur', async () => {
    const ilce = `TestIlce-${Date.now()}`
    // Glifor Istanbul'da (ECZ-34-001) stokta degil
    const arama = await getir(`/stok?barkod=${GLIFOR}&il=Istanbul&ilce=${ilce}`)
    assert.equal(arama.durum, 200)
    const satir = await sorgu(`SELECT Il, Durum, KaynakServis FROM dbo.IlacTalep WHERE Ilce = @ilce`, { ilce: [sql.NVarChar(60), ilce] })
    assert.deepEqual([satir.length, satir[0].Il, satir[0].Durum, satir[0].KaynakServis], [1, 'İstanbul', 'KARSILANAMADI', 'ILACRADAR'])
    const harita = await getir(`/talep-haritasi?il=Istanbul&ilce=${ilce}`)
    assert.equal(harita.govde.talepler.length, 1)
    assert.equal(harita.govde.talepler[0].karsilanmayanSayisi, 1)
    assert.match(harita.govde.talepler[0].ilacAd, /^GLIFOR 1000 MG/i)
    // stoklu arama talep yazmaz
    await getir(`/stok?barkod=${GLUKOFEN}&il=Istanbul&ilce=${ilce}`)
    assert.equal((await getir(`/talep-haritasi?il=Istanbul&ilce=${ilce}`)).govde.talepler[0].talepSayisi, 1)
  })

  it('SOAP ayirt ve durum islemleri DB ile calisir', async () => {
    const a = await soapCagir(s.taban, 'Ayirt', { barkod: GLIFOR, eczaneKodu: 'ECZ-06-001', hastaId: 1 })
    const kod = a.xml.match(/<ayirtmaKodu>([^<]*)</)[1]
    acilanlar.push(kod)
    assert.equal(a.durum, 200)
    const d = await soapCagir(s.taban, 'AyirtmaIptal', { ayirtmaKodu: kod, hastaId: 1 })
    assert.match(d.xml, /<durum>IPTAL<\/durum>/)
  })
})
