// Is katmani: dogrulama, siralama, ayirtma kurallari. SOAP ve REST adaptorleri bunu dogrudan cagirir.
// Girdiler duz nesnedir (tipleri adaptor cevirir); hatalar RadarHatasi olarak firlatilir.
import { RadarHatasi } from './hatalar.js'
import * as depo from '../veri/depo.js'

export const AYIRTMA_SURE_DAKIKA = 60 // dbo.IlacAyirtma CK_IlacAyirtma_Sure: en fazla 60 dk

const BARKOD_DESENI = /^\d{8,14}$/ // dbo.Ilac CK_Ilac_Barkod
const ECZANE_KODU_DESENI = /^ECZ-\d{2}-\d{3}$/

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

function eczaneKaydi(eczane, barkod, konum) {
  const kayit = {
    eczaneKodu: eczane.eczaneKodu,
    ad: eczane.ad,
    il: eczane.il,
    ilce: eczane.ilce,
    nobetciMi: eczane.nobetciMi,
    adet: depo.stokAdedi(eczane.eczaneKodu, barkod),
  }
  if (eczane.guvenSkoru !== null && eczane.guvenSkoru !== undefined) kayit.guvenSkoru = eczane.guvenSkoru
  if (konum && eczane.enlem != null && eczane.boylam != null) kayit.mesafeKm = mesafeKm(konum, eczane)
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

function ilacOzeti(ilac) {
  return { barkod: ilac.barkod, ad: ilac.ad, etkenMadde: ilac.etkenMadde }
}

function ilacGetir(barkod) {
  barkodDogrula(barkod)
  const ilac = depo.ilacBul(barkod)
  if (!ilac) throw new RadarHatasi('ILAC_BULUNAMADI', `Barkodu ${barkod} olan ilac bulunamadi.`)
  return ilac
}

export function stokSorgula({ barkod, il, enlem, boylam }) {
  const ilac = ilacGetir(barkod)
  ilDogrula(il)
  const konum = konumDogrula(enlem, boylam)
  const eczaneler = depo.eczaneleriListele(il).map((e) => eczaneKaydi(e, barkod, konum)).sort(eczaneSirala)
  return { ilac: ilacOzeti(ilac), eczaneler }
}

export function muadilOner({ barkod, il, enlem, boylam }) {
  const ilac = ilacGetir(barkod)
  ilDogrula(il)
  const konum = konumDogrula(enlem, boylam)
  const muadiller = depo.muadilleriBul(barkod).map((m) => ({
    barkod: m.barkod,
    ad: m.ad,
    form: m.form,
    doz: m.doz,
    uretici: m.uretici,
    eczaneler: depo
      .eczaneleriListele(il)
      .map((e) => eczaneKaydi(e, m.barkod, konum))
      .filter((e) => e.adet > 0)
      .sort(eczaneSirala),
  }))
  return { ilac: ilacOzeti(ilac), muadiller }
}

// Ayirtma BEKLIYOR durumunda acilir; eczaci onayi (ONAYLANDI) planned. Sure en fazla 60 dk.
export function ayirt({ barkod, eczaneKodu, adet, hastaId }, simdi = new Date()) {
  ilacGetir(barkod)
  if (typeof eczaneKodu !== 'string' || !ECZANE_KODU_DESENI.test(eczaneKodu)) {
    throw new RadarHatasi('GECERSIZ_ISTEK', 'eczaneKodu ECZ-xx-xxx bicimde olmalidir.')
  }
  const adetDegeri = adet ?? 1
  if (!Number.isInteger(adetDegeri) || adetDegeri < 1) {
    throw new RadarHatasi('GECERSIZ_ISTEK', 'adet 1 veya daha buyuk bir tam sayi olmalidir.')
  }
  if (hastaId != null && (!Number.isInteger(hastaId) || hastaId < 1)) {
    throw new RadarHatasi('GECERSIZ_ISTEK', 'hastaId pozitif bir tam sayi olmalidir.')
  }
  const eczane = depo.eczaneBul(eczaneKodu)
  if (!eczane) throw new RadarHatasi('ECZANE_BULUNAMADI', `${eczaneKodu} kodlu eczane bulunamadi.`)
  if (depo.stokAdedi(eczaneKodu, barkod) < adetDegeri) {
    throw new RadarHatasi('STOK_YOK', `${eczane.ad} icin yeterli stok yok, ayirtma acilmadi.`)
  }
  const baslangic = new Date(Math.floor(simdi.getTime() / 1000) * 1000)
  const bitis = new Date(baslangic.getTime() + AYIRTMA_SURE_DAKIKA * 60 * 1000)
  const kayit = depo.ayirtmaKaydet({
    eczaneKodu,
    barkod,
    adet: adetDegeri,
    hastaId,
    baslangic,
    bitis,
    durum: 'BEKLIYOR',
  })
  return {
    ayirtmaKodu: kayit.ayirtmaKodu,
    durum: kayit.durum,
    eczaneKodu,
    barkod,
    adet: adetDegeri,
    baslangicZamani: baslangic.toISOString().replace('.000Z', 'Z'),
    bitisZamani: bitis.toISOString().replace('.000Z', 'Z'),
    sureDakika: AYIRTMA_SURE_DAKIKA,
  }
}
