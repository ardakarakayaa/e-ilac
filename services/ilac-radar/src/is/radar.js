// Is katmani: dogrulama, siralama, ayirtma kurallari. SOAP ve REST adaptorleri bunu dogrudan cagirir.
// Girdiler duz nesnedir (tipleri adaptor cevirir); hatalar RadarHatasi olarak firlatilir.
// Veriye yalnizca verilen `depo` arayuzuyle ulasir (gercek: src/veri/depo.js, test: test/sahte-depo.js).
import { RadarHatasi } from './hatalar.js'

export const AYIRTMA_SURE_DAKIKA = 60 // dbo.IlacAyirtma CK_IlacAyirtma_Sure: en fazla 60 dk
export const AYIRTMA_LISTE_GUN = 30 // GET /ayirtmalarim: gecmis penceresi

const BARKOD_DESENI = /^\d{8,14}$/ // dbo.Ilac CK_Ilac_Barkod
// Eczaci tarafi gecis tablosu (BEKLIYOR -> ONAYLANDI -> TESLIM_EDILDI, reddedilirse IPTAL). Gecis kurallarinin tek kaynagi budur;
// depo yalniz verilen onceki durumlari denetler ve yeni durumu yazar.
const ECZACI_ROLU = 'ECZACI'
const ECZACI_GECISLERI = {
  onayla: { onceki: ['BEKLIYOR'], yeni: 'ONAYLANDI' },
  reddet: { onceki: ['BEKLIYOR', 'ONAYLANDI'], yeni: 'IPTAL' },
  teslimEt: { onceki: ['ONAYLANDI'], yeni: 'TESLIM_EDILDI' },
}

const ECZANE_KODU_DESENI = /^ECZ-\d{2}-\d{3}$/
const AYIRTMA_KODU_DESENI = /^AYR-[A-Z0-9]{1,16}$/

function barkodDogrula(barkod) {
  if (typeof barkod !== 'string' || !BARKOD_DESENI.test(barkod)) {
    throw new RadarHatasi('GECERSIZ_BARKOD', 'Barkod 8-14 haneli rakamlardan olusmalidir.')
  }
}

function ilDogrula(il) {
  if (typeof il !== 'string' || il.trim() === '' || il.length > 40) {
    throw new RadarHatasi('GECERSIZ_ISTEK', 'il zorunludur (en fazla 40 karakter).')
  }
}

function ilceDogrula(ilce) {
  if (ilce === undefined || ilce === null || ilce === '') return undefined
  if (typeof ilce !== 'string' || ilce.trim() === '' || ilce.length > 60) {
    throw new RadarHatasi('GECERSIZ_ISTEK', 'ilce en fazla 60 karakter olmalidir.')
  }
  return ilce
}

function hastaIdDogrula(hastaId) {
  if (!Number.isInteger(hastaId) || hastaId < 1) {
    throw new RadarHatasi('GECERSIZ_ISTEK', 'hastaId pozitif bir tam sayi olmalidir.')
  }
}

function ayirtmaKoduDogrula(kod) {
  if (typeof kod !== 'string' || !AYIRTMA_KODU_DESENI.test(kod)) {
    throw new RadarHatasi('GECERSIZ_ISTEK', 'ayirtmaKodu AYR-xxxx bicimde olmalidir.')
  }
}

function konumDogrula(enlem, boylam) {
  const enlemVar = enlem !== undefined && enlem !== null
  const boylamVar = boylam !== undefined && boylam !== null
  if (!enlemVar && !boylamVar) return null
  if (enlemVar !== boylamVar) {
    throw new RadarHatasi('GECERSIZ_ISTEK', 'enlem ve boylam birlikte verilmelidir.')
  }
  if (!Number.isFinite(enlem) || enlem < -90 || enlem > 90 || !Number.isFinite(boylam) || boylam < -180 || boylam > 180) {
    throw new RadarHatasi('GECERSIZ_ISTEK', 'enlem -90..90, boylam -180..180 araliginda olmalidir.')
  }
  return { enlem, boylam }
}

function mesafeKm(a, b) {
  const rad = (d) => (d * Math.PI) / 180
  const dEnlem = rad(b.enlem - a.enlem)
  const dBoylam = rad(b.boylam - a.boylam)
  const h = Math.sin(dEnlem / 2) ** 2 + Math.cos(rad(a.enlem)) * Math.cos(rad(b.enlem)) * Math.sin(dBoylam / 2) ** 2
  return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)) * 10) / 10
}

function eczaneKaydi(eczane, adet, konum) {
  const kayit = {
    eczaneKodu: eczane.eczaneKodu,
    ad: eczane.ad,
    il: eczane.il,
    ilce: eczane.ilce,
    nobetciMi: eczane.nobetciMi,
    adet,
  }
  if (eczane.guvenSkoru !== null && eczane.guvenSkoru !== undefined) kayit.guvenSkoru = eczane.guvenSkoru
  if (konum && eczane.enlem != null && eczane.boylam != null) kayit.mesafeKm = mesafeKm(konum, eczane)
  // Eczanenin kendi konumu (harita icin); katalogda yoksa alan yoktur.
  if (eczane.enlem != null && eczane.boylam != null) {
    kayit.enlem = eczane.enlem
    kayit.boylam = eczane.boylam
  }
  return kayit
}

// Stoku olanlar once; sonra mesafe (varsa), nobetci, guven skoru, ad.
function eczaneSirala(a, b) {
  return (
    Number(b.adet > 0) - Number(a.adet > 0) ||
    (a.mesafeKm ?? Infinity) - (b.mesafeKm ?? Infinity) ||
    Number(b.nobetciMi) - Number(a.nobetciMi) ||
    (b.guvenSkoru ?? -1) - (a.guvenSkoru ?? -1) ||
    a.ad.localeCompare(b.ad, 'tr')
  )
}

const ilacOzeti = (ilac) => ({ barkod: ilac.barkod, ad: ilac.ad, etkenMadde: ilac.etkenMadde })

// log: (seviye, alanlar) => void. Talep yazma hatalari aramayi dusurmez, yalniz loglanir.
export function radarOlustur(depo, { log = () => {} } = {}) {
  async function ilacGetir(barkod) {
    barkodDogrula(barkod)
    const ilac = await depo.ilacBul(barkod)
    if (!ilac) throw new RadarHatasi('ILAC_BULUNAMADI', `Barkodu ${barkod} olan ilac bulunamadi.`)
    return ilac
  }

  // Ildeki tum eczanelere ulasilmis, hicbirinde kullanilabilir stok yoksa ve ilce verilmisse karsilanamayan talep kaydedilir.
  // Islemin yapilacagi hastayi oturumdaki kullanicidan turetir.
  //  - kimlik yoksa KIMLIK_YOK (401)
  //  - istenenHastaId yoksa: kullanicinin kendi hastasi (hasta degilse GECERSIZ_ISTEK)
  //  - kendi hastasi ise izinli; baska hasta ise `izin` kurali (veritabani UDF'si) gerekir, yoksa YETKISIZ_ISLEM (403)
  // izin: 'ekle' = dbo.fn_IlacEklemeYetkisi (ayirt, iptal), 'gor' = dbo.fn_HastaErisimVarMi (durum).
  async function hastaCozumle(kimlik, istenenHastaId, izin) {
    if (!kimlik || !Number.isInteger(kimlik.kullaniciId) || kimlik.kullaniciId < 1) {
      throw new RadarHatasi('KIMLIK_YOK', 'Kimlik bilgisi yok; istek gateway uzerinden, oturum acilarak gelmelidir.')
    }
    const kendi = await depo.hastaIdBul(kimlik.kullaniciId)
    if (istenenHastaId === undefined || istenenHastaId === null) {
      if (kendi === null) {
        throw new RadarHatasi('GECERSIZ_ISTEK', 'Bu kullanici bir hasta degil; yakin olarak islem yapiyorsaniz hastaId verin.')
      }
      return kendi
    }
    hastaIdDogrula(istenenHastaId)
    if (istenenHastaId === kendi) return istenenHastaId
    const izinli =
      izin === 'ekle'
        ? await depo.ilacEklemeYetkisiVarMi(istenenHastaId, kimlik.kullaniciId)
        : await depo.hastaErisimiVarMi(istenenHastaId, kimlik.kullaniciId)
    if (!izinli) throw new RadarHatasi('YETKISIZ_ISLEM', 'Bu hasta adina islem yapma yetkiniz yok.')
    return istenenHastaId
  }

  // Eczaci islemleri icin kimlik: gateway kimligi (401) ve ECZACI rolu (erken 403). Asil yetki karari
  // (kullanicinin ayirtmanin eczanesinde aktif calisani olmasi) veritabanindaki dbo.fn_EczaciEczaneYetkisi'dedir.
  function eczaciKullanicisi(kimlik) {
    if (!kimlik || !Number.isInteger(kimlik.kullaniciId) || kimlik.kullaniciId < 1) {
      throw new RadarHatasi('KIMLIK_YOK', 'Kimlik bilgisi yok; istek gateway uzerinden, oturum acilarak gelmelidir.')
    }
    if (kimlik.rol !== ECZACI_ROLU) throw new RadarHatasi('YETKISIZ_ISLEM', 'Bu islem yalniz eczaci rolundeki kullanicilar icindir.')
    return kimlik.kullaniciId
  }

  async function stokSorgula({ barkod, il, ilce, enlem, boylam }) {
    const ilac = await ilacGetir(barkod)
    ilDogrula(il)
    const ilceDegeri = ilceDogrula(ilce)
    const konum = konumDogrula(enlem, boylam)
    const liste = await depo.eczaneleriListele(il)
    const stoklar = await depo.kullanilabilirStoklar([barkod], liste.map((e) => e.eczaneKodu), { il })
    // Stok kaynagina ulasilamayan eczane (anahtari yok) sonuctan atlanir.
    const eczaneler = liste
      .filter((e) => stoklar[barkod][e.eczaneKodu] !== undefined)
      .map((e) => eczaneKaydi(e, stoklar[barkod][e.eczaneKodu], konum))
      .sort(eczaneSirala)
    // Ildeki eczanelerden biri bile erisilemediyse talep kaydedilmez: erisilemeyen eczanenin stogu bilinmedigi icin
    // "karsilanamadi" bilgisi kesin degildir.
    const erisilemeyenVar = eczaneler.length < liste.length
    if (ilceDegeri && !erisilemeyenVar && !eczaneler.some((e) => e.adet > 0)) {
      try {
        await depo.talepKaydet({ ilacId: ilac.ilacId, il, ilce: ilceDegeri })
      } catch (e) {
        log('error', { olay: 'talep_yazilamadi', hata: e?.message })
      }
    }
    return { ilac: ilacOzeti(ilac), eczaneler }
  }

  async function muadilOner({ barkod, il, enlem, boylam }) {
    const ilac = await ilacGetir(barkod)
    ilDogrula(il)
    const konum = konumDogrula(enlem, boylam)
    const muadilListesi = await depo.muadilleriBul(ilac.ilacId)
    const liste = await depo.eczaneleriListele(il)
    const stoklar = await depo.kullanilabilirStoklar(muadilListesi.map((m) => m.barkod), liste.map((e) => e.eczaneKodu), { il })
    const muadiller = muadilListesi.map((m) => ({
      barkod: m.barkod,
      ad: m.ad,
      form: m.form,
      doz: m.doz,
      uretici: m.uretici,
      eczaneler: liste
        .map((e) => eczaneKaydi(e, stoklar[m.barkod][e.eczaneKodu] ?? 0, konum))
        .filter((e) => e.adet > 0)
        .sort(eczaneSirala),
    }))
    return { ilac: ilacOzeti(ilac), muadiller }
  }

  // Ayirtma BEKLIYOR durumunda acilir; eczaci onaylar (ONAYLANDI) ve teslim eder. Sure en fazla 60 dk.
  async function ayirt({ barkod, eczaneKodu, adet, hastaId: istenenHastaId }, kimlik) {
    const ilac = await ilacGetir(barkod)
    if (typeof eczaneKodu !== 'string' || !ECZANE_KODU_DESENI.test(eczaneKodu)) {
      throw new RadarHatasi('GECERSIZ_ISTEK', 'eczaneKodu ECZ-xx-xxx bicimde olmalidir.')
    }
    const adetDegeri = adet ?? 1
    if (!Number.isInteger(adetDegeri) || adetDegeri < 1) {
      throw new RadarHatasi('GECERSIZ_ISTEK', 'adet 1 veya daha buyuk bir tam sayi olmalidir.')
    }
    const hastaId = await hastaCozumle(kimlik, istenenHastaId, 'ekle')
    const eczane = await depo.eczaneBul(eczaneKodu)
    if (!eczane) throw new RadarHatasi('ECZANE_BULUNAMADI', `${eczaneKodu} kodlu eczane bulunamadi.`)
    const kayit = await depo.ayirtmaOlustur({
      ilacId: ilac.ilacId,
      barkod,
      eczaneKodu,
      adet: adetDegeri,
      hastaId,
      sureDakika: AYIRTMA_SURE_DAKIKA,
    })
    if (!kayit) throw new RadarHatasi('STOK_YOK', `${eczane.ad} icin yeterli stok yok, ayirtma acilmadi.`)
    return {
      ayirtmaKodu: kayit.ayirtmaKodu,
      durum: kayit.durum,
      eczaneKodu: kayit.eczaneKodu,
      barkod: kayit.barkod,
      adet: kayit.adet,
      baslangicZamani: kayit.baslangicZamani,
      bitisZamani: kayit.bitisZamani,
      sureDakika: AYIRTMA_SURE_DAKIKA,
    }
  }

  async function ayirtmaDurum({ ayirtmaKodu, hastaId: istenenHastaId }, kimlik) {
    ayirtmaKoduDogrula(ayirtmaKodu)
    const hastaId = await hastaCozumle(kimlik, istenenHastaId, 'gor')
    const kayit = await depo.ayirtmaGetir(ayirtmaKodu, hastaId)
    if (!kayit) throw new RadarHatasi('AYIRTMA_BULUNAMADI', `${ayirtmaKodu} kodlu ayirtma bulunamadi.`)
    return kayit
  }

  // Hastanin son 30 gundeki ayirtmalari, en yeni ustte. Hasta, kimlikten (veya yakin icin hastaId'den) cozulur;
  // yakin kurali durum sorgusuyla ayni: dbo.fn_HastaErisimVarMi. Suresi dolanlar depoda kapatilir.
  async function hastaAyirtmalari({ hastaId: istenenHastaId }, kimlik) {
    const hastaId = await hastaCozumle(kimlik, istenenHastaId, 'gor')
    return { ayirtmalar: await depo.hastaAyirtmalari(hastaId, { gun: AYIRTMA_LISTE_GUN }) }
  }

  async function ayirtmaIptal({ ayirtmaKodu, hastaId: istenenHastaId }, kimlik) {
    ayirtmaKoduDogrula(ayirtmaKodu)
    const hastaId = await hastaCozumle(kimlik, istenenHastaId, 'ekle')
    const sonuc = await depo.ayirtmaIptalEt(ayirtmaKodu, hastaId)
    if (!sonuc) throw new RadarHatasi('AYIRTMA_BULUNAMADI', `${ayirtmaKodu} kodlu ayirtma bulunamadi.`)
    if (!sonuc.iptalEdildi) {
      throw new RadarHatasi('AYIRTMA_DURUMU_UYGUN_DEGIL', `Ayirtma ${sonuc.durum} durumunda; yalniz BEKLIYOR veya ONAYLANDI iptal edilebilir.`)
    }
    return { ayirtmaKodu, durum: sonuc.durum }
  }

  async function eczaciGecisi(ad, { ayirtmaKodu }, kimlik) {
    const kullaniciId = eczaciKullanicisi(kimlik)
    ayirtmaKoduDogrula(ayirtmaKodu)
    const gecis = ECZACI_GECISLERI[ad]
    const sonuc = await depo.ayirtmaEczaciGecisi({ ayirtmaKodu, kullaniciId, oncekiDurumlar: gecis.onceki, yeniDurum: gecis.yeni })
    if (sonuc.sonuc === 'YOK') throw new RadarHatasi('AYIRTMA_BULUNAMADI', `${ayirtmaKodu} kodlu ayirtma bulunamadi.`)
    if (sonuc.sonuc === 'YETKISIZ') throw new RadarHatasi('YETKISIZ_ISLEM', 'Bu ayirtma sizin eczanenize ait degil.')
    if (sonuc.sonuc === 'DURUM') {
      throw new RadarHatasi(
        'AYIRTMA_DURUMU_UYGUN_DEGIL',
        `Ayirtma ${sonuc.durum} durumunda; bu islem yalniz ${gecis.onceki.join(' veya ')} durumundaki ayirtmaya uygulanir.`,
      )
    }
    return { ayirtmaKodu, durum: sonuc.durum, stokHareketiYazildi: sonuc.stokHareketiYazildi }
  }

  async function ayirtmaOnayla(girdi, kimlik) {
    const { ayirtmaKodu, durum } = await eczaciGecisi('onayla', girdi, kimlik)
    return { ayirtmaKodu, durum }
  }

  async function ayirtmaReddet(girdi, kimlik) {
    const { ayirtmaKodu, durum } = await eczaciGecisi('reddet', girdi, kimlik)
    return { ayirtmaKodu, durum }
  }

  // Ayirtma bir recete kalemine bagliysa depo, hastanin stok defterine ALIM hareketini ayni transaction'da yazar.
  const ayirtmaTeslimEt = (girdi, kimlik) => eczaciGecisi('teslimEt', girdi, kimlik)

  // Eczacinin aktif calistigi eczanenin acik (BEKLIYOR/ONAYLANDI, suresi dolmamis) ayirtmalari.
  async function eczaneAyirtmalari(kimlik) {
    return { ayirtmalar: await depo.eczaneAyirtmalari(eczaciKullanicisi(kimlik)) }
  }

  async function talepHaritasi({ il, ilce }) {
    if (il !== undefined && il !== null && il !== '') ilDogrula(il)
    const ilceDegeri = ilceDogrula(ilce)
    return { talepler: await depo.talepHaritasi({ il: il || undefined, ilce: ilceDegeri }) }
  }

  async function saglik() {
    await depo.saglikKontrol()
    return { veritabani: 'bagli' }
  }

  return {
    stokSorgula,
    muadilOner,
    ayirt,
    ayirtmaDurum,
    hastaAyirtmalari,
    ayirtmaIptal,
    ayirtmaOnayla,
    ayirtmaReddet,
    ayirtmaTeslimEt,
    eczaneAyirtmalari,
    talepHaritasi,
    saglik,
  }
}
