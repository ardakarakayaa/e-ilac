// Is katmani: dogrulama, siralama, ayirtma kurallari. SOAP ve REST adaptorleri bunu dogrudan cagirir.
// Girdiler duz nesnedir (tipleri adaptor cevirir); hatalar RadarHatasi olarak firlatilir.
// Veriye yalnizca verilen `depo` arayuzuyle ulasir (gercek: src/veri/depo.js, test: test/sahte-depo.js).
import { RadarHatasi } from './hatalar.js'
import { sonrakiEczaneKodu } from './plaka.js'

export const AYIRTMA_SURE_DAKIKA = 60 // dbo.IlacAyirtma CK_IlacAyirtma_Sure: en fazla 60 dk
export const AYIRTMA_LISTE_GUN = 30 // GET /ayirtmalar: gecmis penceresi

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

// Katalog 13 haneli barkod tutar. GTIN-14 (baştaki 0) ve UPC-A (12 hane) buna indirgenir.
function barkodNormalize(barkod) {
  barkodDogrula(barkod)
  if (barkod.length === 14 && barkod.startsWith('0')) return barkod.slice(1)
  if (barkod.length === 12) return `0${barkod}`
  return barkod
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
  return ilce.trim()
}

function bolgeAnahtar(deger) {
  return String(deger || '')
    .trim()
    .toLocaleLowerCase('tr-TR')
    .replaceAll('ı', 'i')
    .replaceAll('ş', 's')
    .replaceAll('ğ', 'g')
    .replaceAll('ü', 'u')
    .replaceAll('ö', 'o')
    .replaceAll('ç', 'c')
}

function ilceEsit(a, b) {
  return bolgeAnahtar(a) === bolgeAnahtar(b)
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
    onerilenMi: false,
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

// Broker: stok > 0 adaylar siralandiktan sonra listedeki ilk uygun eczane tek oneri olur.
function oneriIsaretle(liste) {
  const ilk = liste.find((e) => e.adet > 0)
  return liste.map((e) => ({ ...e, onerilenMi: Boolean(ilk && e.eczaneKodu === ilk.eczaneKodu) }))
}

function receteKalemIdDogrula(receteKalemId) {
  if (receteKalemId === undefined || receteKalemId === null || receteKalemId === '') return undefined
  if (!Number.isInteger(receteKalemId) || receteKalemId < 1) {
    throw new RadarHatasi('GECERSIZ_ISTEK', 'receteKalemId pozitif bir tam sayi olmalidir.')
  }
  return receteKalemId
}

function bugunYerel() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const ilacOzeti = (ilac) => ({ barkod: ilac.barkod, ad: ilac.ad, etkenMadde: ilac.etkenMadde })

// log: (seviye, alanlar) => void. Talep yazma hatalari aramayi dusurmez, yalniz loglanir.
export function radarOlustur(depo, { log = () => {} } = {}) {
  async function ilacGetir(barkod) {
    const katalogBarkod = barkodNormalize(barkod)
    const ilac = await depo.ilacBul(katalogBarkod)
    if (!ilac) throw new RadarHatasi('ILAC_BULUNAMADI', `Barkodu ${katalogBarkod} olan ilac bulunamadi.`)
    return ilac
  }

  // Ilce verilmisse o ilcedeki, yoksa ildeki eczanelere bakilir. Hepsi erisilmis ve stok yoksa talep kaydedilir.
  // Islemin yapilacagi hastayi oturumdaki kullanicidan turetir.
  //  - kimlik yoksa KIMLIK_YOK (401)
  //  - istenenHastaId yoksa: kullanicinin kendi hastasi (hasta degilse GECERSIZ_ISTEK)
  //  - kendi hastasi ise izinli; baska hasta ise `izin` kurali (veritabani UDF'si) gerekir, yoksa YETKISIZ_ISLEM (403)
  // izin: 'ekle' = dbo.fn_AyirtmaYetkisi (ayirt, iptal), 'gor' = dbo.fn_HastaErisimVarMi (durum).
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
    const katalogBarkod = ilac.barkod
    ilDogrula(il)
    const ilceDegeri = ilceDogrula(ilce)
    const konum = konumDogrula(enlem, boylam)
    const ildekiler = await depo.eczaneleriListele(il)
    const liste = ilceDegeri ? ildekiler.filter((e) => ilceEsit(e.ilce, ilceDegeri)) : ildekiler
    const stoklar = await depo.kullanilabilirStoklar([katalogBarkod], liste.map((e) => e.eczaneKodu), { il })
    // Stok kaynagina ulasilamayan eczane (anahtari yok) sonuctan atlanir.
    const eczaneler = oneriIsaretle(
      liste
        .filter((e) => stoklar[katalogBarkod][e.eczaneKodu] !== undefined)
        .map((e) => eczaneKaydi(e, stoklar[katalogBarkod][e.eczaneKodu], konum))
        .sort(eczaneSirala),
    )
    // Aranan bolgedeki eczanelerden biri bile erisilemediyse talep kaydedilmez: erisilemeyen eczanenin stogu bilinmedigi icin
    // "karsilanamadi" bilgisi kesin degildir.
    const erisilemeyenVar = eczaneler.length < liste.length
    if (ilceDegeri && !erisilemeyenVar && !eczaneler.some((e) => e.adet > 0)) {
      try {
        await depo.talepKaydet({ ilacId: ilac.ilacId, il, ilce: ilceDegeri })
      } catch (e) {
        log('error', { olay: 'talep_yazilamadi', hata: e?.message })
      }
    }
    if (eczaneler.some((e) => e.adet > 0) && typeof depo.haberVerStokGelince === 'function') {
      try {
        await depo.haberVerStokGelince({ ilacId: ilac.ilacId, il, ilce: ilceDegeri, eczaneler })
      } catch (e) {
        log('error', { olay: 'haber_ver_islenemedi', hata: e?.message })
      }
    }
    return { ilac: ilacOzeti(ilac), eczaneler }
  }

  async function muadilOner({ barkod, il, ilce, enlem, boylam }) {
    const ilac = await ilacGetir(barkod)
    ilDogrula(il)
    const ilceDegeri = ilceDogrula(ilce)
    const konum = konumDogrula(enlem, boylam)
    const muadilListesi = await depo.muadilleriBul(ilac.ilacId)
    const ildekiler = await depo.eczaneleriListele(il)
    const liste = ilceDegeri ? ildekiler.filter((e) => ilceEsit(e.ilce, ilceDegeri)) : ildekiler
    const stoklar = await depo.kullanilabilirStoklar(muadilListesi.map((m) => m.barkod), liste.map((e) => e.eczaneKodu), { il })
    const muadiller = muadilListesi.map((m) => ({
      barkod: m.barkod,
      ad: m.ad,
      form: m.form,
      doz: m.doz,
      uretici: m.uretici,
      eczaneler: oneriIsaretle(
        liste
          .map((e) => eczaneKaydi(e, stoklar[m.barkod][e.eczaneKodu] ?? 0, konum))
          .filter((e) => e.adet > 0)
          .sort(eczaneSirala),
      ),
    }))
    return { ilac: ilacOzeti(ilac), muadiller }
  }

  // Ayirtma BEKLIYOR durumunda acilir; eczaci onaylar (ONAYLANDI) ve teslim eder. Sure en fazla 60 dk.
  async function ayirt({ barkod, eczaneKodu, adet, hastaId: istenenHastaId, receteKalemId: istenenKalemId }, kimlik) {
    const ilac = await ilacGetir(barkod)
    if (typeof eczaneKodu !== 'string' || !ECZANE_KODU_DESENI.test(eczaneKodu)) {
      throw new RadarHatasi('GECERSIZ_ISTEK', 'eczaneKodu ECZ-xx-xxx bicimde olmalidir.')
    }
    const adetDegeri = adet ?? 1
    if (!Number.isInteger(adetDegeri) || adetDegeri < 1) {
      throw new RadarHatasi('GECERSIZ_ISTEK', 'adet 1 veya daha buyuk bir tam sayi olmalidir.')
    }
    const receteKalemId = receteKalemIdDogrula(istenenKalemId)
    const hastaId = await hastaCozumle(kimlik, istenenHastaId, 'ekle')
    const eczane = await depo.eczaneBul(eczaneKodu)
    if (!eczane) throw new RadarHatasi('ECZANE_BULUNAMADI', `${eczaneKodu} kodlu eczane bulunamadi.`)
    if (receteKalemId !== undefined) {
      const kalem = typeof depo.receteKalemBul === 'function' ? await depo.receteKalemBul(receteKalemId) : null
      const bugun = bugunYerel()
      if (
        !kalem ||
        kalem.hastaId !== hastaId ||
        kalem.ilacId !== ilac.ilacId ||
        !kalem.aktifMi ||
        String(kalem.bitisTarihi) < bugun ||
        String(kalem.baslangicTarihi) > bugun
      ) {
        throw new RadarHatasi('RECETE_KALEM_UYUMSUZ', 'Recete kalemi bu hasta ve ilac ile uyusmuyor.')
      }
    }
    const kayit = await depo.ayirtmaOlustur({
      ilacId: ilac.ilacId,
      barkod: ilac.barkod,
      eczaneKodu,
      adet: adetDegeri,
      hastaId,
      receteKalemId,
      sureDakika: AYIRTMA_SURE_DAKIKA,
    })
    if (!kayit) throw new RadarHatasi('STOK_YOK', `${eczane.ad} icin yeterli stok yok, ayirtma acilmadi.`)
    const yanit = {
      ayirtmaKodu: kayit.ayirtmaKodu,
      durum: kayit.durum,
      eczaneKodu: kayit.eczaneKodu,
      barkod: kayit.barkod,
      adet: kayit.adet,
      baslangicZamani: kayit.baslangicZamani,
      bitisZamani: kayit.bitisZamani,
      sureDakika: AYIRTMA_SURE_DAKIKA,
    }
    if (kayit.receteKalemId) yanit.receteKalemId = kayit.receteKalemId
    return yanit
  }

  async function ayirtmaDurum({ ayirtmaKodu, hastaId: istenenHastaId }, kimlik) {
    ayirtmaKoduDogrula(ayirtmaKodu)
    const hastaId = await hastaCozumle(kimlik, istenenHastaId, 'gor')
    const kayit = await depo.ayirtmaGetir(ayirtmaKodu, hastaId)
    if (!kayit) throw new RadarHatasi('AYIRTMA_BULUNAMADI', `${ayirtmaKodu} kodlu ayirtma bulunamadi.`)
    return kayit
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
  // ADMIN secilen eczanenin ayni listedeki kayitlarini okur; onay/red/teslim eczacida kalir.
  async function eczaneAyirtmalari(kimlik, eczaneKodu) {
    kimlikGerekli(kimlik)
    if (kimlik.rol === 'ADMIN') {
      if (typeof eczaneKodu !== 'string' || !ECZANE_KODU_DESENI.test(eczaneKodu)) {
        throw new RadarHatasi('GECERSIZ_ISTEK', 'ADMIN ayirtma listesinde eczaneKodu ECZ-xx-xxx bicimde olmalidir.')
      }
      const eczane = await depo.eczaneBul(eczaneKodu)
      if (!eczane) throw new RadarHatasi('ECZANE_BULUNAMADI', `${eczaneKodu} kodlu eczane bulunamadi.`)
      return { ayirtmalar: await depo.eczaneAyirtmalariEczane(eczane.eczaneKodu) }
    }
    return { ayirtmalar: await depo.eczaneAyirtmalari(eczaciKullanicisi(kimlik)) }
  }

  function stokYoneticisi(kimlik) {
    if (!kimlik || !Number.isInteger(kimlik.kullaniciId) || kimlik.kullaniciId < 1) {
      throw new RadarHatasi('KIMLIK_YOK', 'Kimlik bilgisi yok; istek gateway uzerinden, oturum acilarak gelmelidir.')
    }
    if (kimlik.rol !== ECZACI_ROLU && kimlik.rol !== 'ADMIN') {
      throw new RadarHatasi('YETKISIZ_ISLEM', 'Bu islem eczaci veya ADMIN rolune aciktir.')
    }
    return kimlik
  }

  function adminKullanicisi(kimlik) {
    kimlikGerekli(kimlik)
    if (kimlik.rol !== 'ADMIN') throw new RadarHatasi('YETKISIZ_ISLEM', 'Bu islem yalniz ADMIN rolune aciktir.')
    return kimlik.kullaniciId
  }

  async function eczaciEczaneCoz(kimlik, eczaneKodu) {
    const kullaniciId = kimlik.kullaniciId
    if (eczaneKodu !== undefined && eczaneKodu !== null && eczaneKodu !== '') {
      if (typeof eczaneKodu !== 'string' || !ECZANE_KODU_DESENI.test(eczaneKodu)) {
        throw new RadarHatasi('GECERSIZ_ISTEK', 'eczaneKodu ECZ-xx-xxx bicimde olmalidir.')
      }
      const eczane = await depo.eczaneBul(eczaneKodu)
      if (!eczane) throw new RadarHatasi('ECZANE_BULUNAMADI', `${eczaneKodu} kodlu eczane bulunamadi.`)
      if (kimlik.rol === 'ADMIN') return eczane
      if (!(await depo.eczaciEczaneYetkisiVarMi(kullaniciId, eczaneKodu))) {
        throw new RadarHatasi('YETKISIZ_ISLEM', 'Bu eczanenin stogunu guncelleme yetkiniz yok.')
      }
      return eczane
    }
    if (kimlik.rol === 'ADMIN') throw new RadarHatasi('GECERSIZ_ISTEK', 'ADMIN stok isleminde eczaneKodu vermelidir.')
    const liste = await depo.eczaciEczaneleri(kullaniciId)
    if (!liste.length) throw new RadarHatasi('YETKISIZ_ISLEM', 'Aktif eczane baglantiniz yok.')
    if (liste.length > 1) throw new RadarHatasi('GECERSIZ_ISTEK', 'Birden fazla eczane icin eczaneKodu verilmelidir.')
    return liste[0]
  }

  function stokAdediDogrula(adet) {
    if (!Number.isInteger(adet) || adet < 0 || adet > 99999) {
      throw new RadarHatasi('GECERSIZ_ISTEK', 'adet 0 ile 99999 arasinda bir tam sayi olmalidir.')
    }
  }

  async function eczaneStokOku({ barkod, eczaneKodu }, kimlik) {
    stokYoneticisi(kimlik)
    barkodDogrula(barkod)
    const eczane = await eczaciEczaneCoz(kimlik, eczaneKodu)
    const ilac = await ilacGetir(barkod)
    const adet = await depo.eczaneFizikselStok(eczane.eczaneKodu, ilac.barkod)
    return { eczaneKodu: eczane.eczaneKodu, eczaneAd: eczane.ad, barkod: ilac.barkod, ilacAd: ilac.ad, adet }
  }

  async function eczaneStokGuncelle({ barkod, adet, eczaneKodu }, kimlik) {
    stokYoneticisi(kimlik)
    barkodDogrula(barkod)
    stokAdediDogrula(adet)
    const eczane = await eczaciEczaneCoz(kimlik, eczaneKodu)
    const ilac = await ilacGetir(barkod)
    const sonraki = await depo.eczaneStokGuncelle(eczane.eczaneKodu, ilac.barkod, adet)
    if (sonraki > 0 && typeof depo.haberVerStokGelince === 'function') {
      try {
        await depo.haberVerStokGelince({
          ilacId: ilac.ilacId,
          il: eczane.il,
          ilce: eczane.ilce,
          eczaneler: [{ eczaneKodu: eczane.eczaneKodu, ilce: eczane.ilce, adet: sonraki }],
        })
      } catch (e) {
        log('error', { olay: 'haber_ver_islenemedi', hata: e?.message })
      }
    }
    return { eczaneKodu: eczane.eczaneKodu, barkod: ilac.barkod, adet: sonraki }
  }

  async function hastaAyirtmaListesi({ hastaId: istenenHastaId }, kimlik) {
    const hastaId = await hastaCozumle(kimlik, istenenHastaId, 'gor')
    return { ayirtmalar: await depo.hastaAyirtmalari(hastaId, { gun: AYIRTMA_LISTE_GUN }) }
  }

  function kimlikGerekli(kimlik) {
    if (!kimlik || !Number.isInteger(kimlik.kullaniciId) || kimlik.kullaniciId < 1) {
      throw new RadarHatasi('KIMLIK_YOK', 'Kimlik bilgisi yok; istek gateway uzerinden, oturum acilarak gelmelidir.')
    }
    return kimlik.kullaniciId
  }

  async function haberVerKaydet({ barkod, il, ilce }, kimlik) {
    const kullaniciId = kimlikGerekli(kimlik)
    const ilac = await ilacGetir(barkod)
    ilDogrula(il)
    const ilceDegeri = ilceDogrula(ilce)
    return depo.haberVerKaydet({ kullaniciId, ilacId: ilac.ilacId, il, ilce: ilceDegeri })
  }

  async function haberVerListele(kimlik) {
    return { kayitlar: await depo.haberVerListe(kimlikGerekli(kimlik)) }
  }

  async function haberVerIptalEt({ haberVerId }, kimlik) {
    const kullaniciId = kimlikGerekli(kimlik)
    if (!Number.isInteger(haberVerId) || haberVerId < 1) throw new RadarHatasi('GECERSIZ_ISTEK', 'haberVerId pozitif bir tam sayi olmalidir.')
    const kayit = await depo.haberVerIptal(haberVerId, kullaniciId)
    if (!kayit) throw new RadarHatasi('AYIRTMA_BULUNAMADI', 'Aktif haber ver kaydi bulunamadi.')
    return { haberVerId: kayit.haberVerId, durum: 'IPTAL' }
  }

  function metinAlani(deger, ad, enCok) {
    if (typeof deger !== 'string' || deger.trim() === '' || deger.trim().length > enCok) {
      throw new RadarHatasi('GECERSIZ_ISTEK', `${ad} zorunludur (en fazla ${enCok} karakter).`)
    }
    return deger.trim()
  }

  async function eczaneListesi({ il }, kimlik) {
    kimlikGerekli(kimlik)
    if (il) ilDogrula(il)
    if (kimlik.rol === 'ADMIN') return { eczaneler: await depo.eczaneleriTumunuListele(il || undefined) }
    if (kimlik.rol === ECZACI_ROLU) {
      const liste = await depo.eczaciEczaneleri(kimlik.kullaniciId)
      return { eczaneler: il ? liste.filter((e) => e.il.toLocaleUpperCase('tr') === il.toLocaleUpperCase('tr')) : liste }
    }
    throw new RadarHatasi('YETKISIZ_ISLEM', 'Eczane listesi yalniz ADMIN veya ECZACI rolune aciktir.')
  }

  async function eczaneEkle(girdi, kimlik) {
    adminKullanicisi(kimlik)
    const ad = metinAlani(girdi.ad, 'ad', 120)
    const il = metinAlani(girdi.il, 'il', 40)
    const ilce = metinAlani(girdi.ilce, 'ilce', 60)
    const telefon = girdi.telefon == null || girdi.telefon === '' ? null : String(girdi.telefon).trim()
    if (telefon && (telefon.length > 20 || !/^[0-9+() -]+$/.test(telefon))) {
      throw new RadarHatasi('GECERSIZ_ISTEK', 'telefon en fazla 20 karakter olmalidir.')
    }
    const enlem = girdi.enlem == null || girdi.enlem === '' ? null : Number(girdi.enlem)
    const boylam = girdi.boylam == null || girdi.boylam === '' ? null : Number(girdi.boylam)
    if ((enlem == null) !== (boylam == null)) throw new RadarHatasi('GECERSIZ_ISTEK', 'enlem ve boylam birlikte verilmelidir.')
    if (enlem != null && (!Number.isFinite(enlem) || enlem < -90 || enlem > 90 || !Number.isFinite(boylam) || boylam < -180 || boylam > 180)) {
      throw new RadarHatasi('GECERSIZ_ISTEK', 'enlem ve boylam gecerli koordinat olmalidir.')
    }
    const kod = sonrakiEczaneKodu(il, await depo.eczaneKodlari())
    if (!kod) throw new RadarHatasi('GECERSIZ_ISTEK', 'il adi taninmadi; plaka kodu uretilemedi.')
    const eczane = await depo.eczaneEkle({
      eczaneKodu: kod,
      ad,
      il,
      ilce,
      telefon,
      enlem,
      boylam,
      nobetciMi: Boolean(girdi.nobetciMi),
    })
    return eczane
  }

  function bolgeAnahtari(il, ilce) {
    return `${String(il || '').toLocaleUpperCase('tr')}|${String(ilce || '').toLocaleUpperCase('tr')}`
  }

  async function talepHaritasi({ il, ilce }, kimlik) {
    kimlikGerekli(kimlik)
    if (kimlik.rol !== 'ADMIN' && kimlik.rol !== ECZACI_ROLU) {
      throw new RadarHatasi('YETKISIZ_ISLEM', 'Karsilanmayan talep listesi yalniz eczaci veya ADMIN icindir.')
    }
    if (il !== undefined && il !== null && il !== '') ilDogrula(il)
    const ilceDegeri = ilceDogrula(ilce)
    let talepler = await depo.talepHaritasi({ il: il || undefined, ilce: ilceDegeri })
    if (kimlik.rol === ECZACI_ROLU) {
      const izinli = new Set((await depo.eczaciEczaneleri(kimlik.kullaniciId)).map((e) => bolgeAnahtari(e.il, e.ilce)))
      talepler = talepler.filter((t) => izinli.has(bolgeAnahtari(t.il, t.ilce)))
    }
    return { talepler }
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
    ayirtmaIptal,
    ayirtmaOnayla,
    ayirtmaReddet,
    ayirtmaTeslimEt,
    eczaneAyirtmalari,
    eczaneStokOku,
    eczaneStokGuncelle,
    eczaneListesi,
    eczaneEkle,
    hastaAyirtmaListesi,
    haberVerKaydet,
    haberVerListele,
    haberVerIptalEt,
    talepHaritasi,
    saglik,
  }
}
