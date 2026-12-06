// Veri erisiminin TEK noktasi. Is katmani (src/is/radar.js) veriye yalnizca buradan ulasir.
//
// GECICI: Bu PR'da veritabani baglantisi yok; ornek veri JSON dosyalarindan okunur ve
// ayirtmalar bellekte tutulur. Sonraki PR'da yalniz bu modul degisecek:
//   - ilac / muadil  -> dbo.Ilac, dbo.fn_MuadilIlaclar (@IlacId alir; barkod once dbo.Ilac.Barkod ile IlacId'ye cevrilir)
//   - eczane         -> dbo.Eczane (eczaneKodu = dbo.Eczane.IlacRadarRefId)
//   - ayirtma        -> dbo.IlacAyirtma (GECICI - sonraki PR'da dbo.IlacAyirtma'ya tasinacak;
//                       HastaId orada NOT NULL, hastaId'siz ayirtma kabul edilmeyecek)
//   - stok           -> eczane servislerinden anlik sorgu (stok verisinin sahibi eczanedir;
//                       bkz. docs/ILACRADAR.md "Tasarim karari"). Bu PR'da eczane kodu -> stok
//                       olarak ayrilmis ornek veri (data/stoklar.json) kullanilir.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const veriKlasoru = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'data')

function jsonOku(ad) {
  return JSON.parse(fs.readFileSync(path.join(veriKlasoru, ad), 'utf8'))
}

const ilaclar = jsonOku('ilaclar.json')
const eczaneler = jsonOku('eczaneler.json')

// --- GECICI: asagidaki durum bellektedir, surec kapaninca kaybolur ---
let stoklar
let ayirtmalar
let sayac

export function sifirla() {
  const { _aciklama, ...stok } = jsonOku('stoklar.json')
  stoklar = stok
  ayirtmalar = []
  sayac = 0
}
sifirla()

// Il karsilastirmasi: buyuk/kucuk harf ve Turkce karakter farkini yok sayar.
export function ilAnahtari(deger) {
  return String(deger)
    .toLocaleLowerCase('tr-TR')
    .replaceAll('ı', 'i')
    .replaceAll('ş', 's')
    .replaceAll('ğ', 'g')
    .replaceAll('ü', 'u')
    .replaceAll('ö', 'o')
    .replaceAll('ç', 'c')
    .trim()
}

export function ilacBul(barkod) {
  return ilaclar.find((i) => i.barkod === barkod) ?? null
}

// Ayni etken maddeli diger ilaclar (dbo.fn_MuadilIlaclar karsiligi).
export function muadilleriBul(barkod) {
  const ilac = ilacBul(barkod)
  if (!ilac) return []
  return ilaclar.filter((i) => i.etkenMadde === ilac.etkenMadde && i.barkod !== barkod)
}

export function eczaneBul(eczaneKodu) {
  return eczaneler.find((e) => e.eczaneKodu === eczaneKodu) ?? null
}

export function eczaneleriListele(il) {
  const anahtar = ilAnahtari(il)
  return eczaneler.filter((e) => ilAnahtari(e.il) === anahtar)
}

export function stokAdedi(eczaneKodu, barkod) {
  return stoklar[eczaneKodu]?.[barkod] ?? 0
}

// GECICI: ayirtma kaydi bellekte tutulur ve stoktan dusulur (sonraki PR'da dbo.IlacAyirtma).
export function ayirtmaKaydet({ eczaneKodu, barkod, adet, hastaId, baslangic, bitis, durum }) {
  stoklar[eczaneKodu][barkod] -= adet
  sayac += 1
  const kayit = {
    ayirtmaKodu: `AYR-T${String(sayac).padStart(4, '0')}`,
    eczaneKodu,
    barkod,
    adet,
    hastaId: hastaId ?? null,
    baslangic,
    bitis,
    durum,
  }
  ayirtmalar.push(kayit)
  return kayit
}
