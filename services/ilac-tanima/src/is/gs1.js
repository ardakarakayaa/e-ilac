// GS1 barkod (EAN-8/UPC-A/EAN-13/GTIN-14) ve ilaç karekodu (GS1 DataMatrix) çözümleme. Saf fonksiyonlar.
// Türkiye'de ilaç kutusundaki karekod (İTS): (01) GTIN-14, (21) seri no, (17) son kullanma YYAAGG, (10) parti no.
// Okuyucular çıktıyı farklı verir: GS (0x1D) ayraçlı ham metin, "]d2" sembol öneki, "(01)...(21)..." parantezli
// gösterim veya ayraçsız düz metin. Hepsi desteklenir; ayraçsız metinde değişken alanlar sezgisel ayrılır.

const GS = String.fromCharCode(29)
const SABIT = { '01': 14, '17': 6, '11': 6, '15': 6 }
const DEGISKEN = { 21: 20, 10: 20 }
const AI_ADLARI = { '01': 'gtin', 21: 'seriNo', 17: 'sonKullanma', 10: 'partiNo', 11: 'uretimTarihi', 15: 'tavsiyeEdilenTarih' }

// Mod-10 kontrol hanesi (GS1): sağdan, kontrol hanesi hariç, ağırlıklar 3,1,3,1...
export function kontrolHanesiGecerliMi(kod) {
  if (!/^\d{8}$|^\d{12,14}$/.test(kod)) return false
  const govde = kod.slice(0, -1)
  let toplam = 0
  for (let i = 0; i < govde.length; i++) {
    const rakam = Number(govde[govde.length - 1 - i])
    toplam += rakam * (i % 2 === 0 ? 3 : 1)
  }
  return (10 - (toplam % 10)) % 10 === Number(kod.at(-1))
}

// GTIN-14 (0 ile başlayan) -> katalogdaki 13 haneli barkod; UPC-A (12) -> 0 ekli EAN-13.
export function barkodNormalize(kod) {
  if (kod.length === 14 && kod.startsWith('0')) return kod.slice(1)
  if (kod.length === 12) return `0${kod}`
  return kod
}

// YYAAGG -> YYYY-AA-GG; GG = 00 ise ayın son günü (GS1 kuralı). Geçersizse null.
export function gs1Tarih(yyaagg) {
  if (!/^\d{6}$/.test(yyaagg)) return null
  const yil = 2000 + Number(yyaagg.slice(0, 2))
  const ay = Number(yyaagg.slice(2, 4))
  let gun = Number(yyaagg.slice(4, 6))
  if (ay < 1 || ay > 12) return null
  const sonGun = new Date(Date.UTC(yil, ay, 0)).getUTCDate()
  if (gun === 0) gun = sonGun
  if (gun > sonGun) return null
  return `${yil}-${String(ay).padStart(2, '0')}-${String(gun).padStart(2, '0')}`
}

function parantezliCoz(metin) {
  const alanlar = {}
  for (const m of metin.matchAll(/\((\d{2})\)([^(]*)/g)) alanlar[m[1]] = m[2].trim()
  return alanlar
}

function hamCoz(metin) {
  const alanlar = {}
  let i = 0
  while (i < metin.length) {
    if (metin[i] === GS) {
      i += 1
      continue
    }
    const ai = metin.slice(i, i + 2)
    i += 2
    if (SABIT[ai]) {
      alanlar[ai] = metin.slice(i, i + SABIT[ai])
      i += SABIT[ai]
    } else if (DEGISKEN[ai]) {
      const gsKonum = metin.indexOf(GS, i)
      let son = gsKonum === -1 ? metin.length : gsKonum
      if (gsKonum === -1) {
        // Ayraçsız çıktı: değişken alandan sonra gelen "17YYAAGG" veya "10" alanını sezgisel ayır.
        const kalan = metin.slice(i, son)
        const m = ai === '21' ? kalan.match(/^(.{1,20}?)(17\d{6})(10.{1,20})?$/) : null
        if (m && gs1Tarih(m[2].slice(2))) son = i + m[1].length
      }
      alanlar[ai] = metin.slice(i, Math.min(son, i + DEGISKEN[ai]))
      i = son
    } else {
      return null // tanınmayan AI: karekod değil
    }
  }
  return alanlar
}

// Okunan metni çözer. Dönüş: { tur: 'BARKOD' | 'KAREKOD', gtin, barkod, seriNo?, partiNo?, sonKullanmaTarihi?, kontrolHanesiGecerli }
// Çözülemezse null.
export function kodCoz(hamMetin) {
  if (typeof hamMetin !== 'string') return null
  let metin = hamMetin.replace(/\r|\n/g, '').trim()
  metin = metin.replace(/^\][A-Za-z]\d/, '') // sembol tanımlayıcı (]d2, ]C1, ]Q3, ]E0)
  if (metin.startsWith(GS)) metin = metin.slice(1)
  if (/^\d{8}$|^\d{12,14}$/.test(metin)) {
    return { tur: 'BARKOD', gtin: metin, barkod: barkodNormalize(metin), kontrolHanesiGecerli: kontrolHanesiGecerliMi(metin) }
  }
  const alanlar = metin.startsWith('(') ? parantezliCoz(metin) : metin.startsWith('01') ? hamCoz(metin) : null
  if (!alanlar || !/^\d{14}$/.test(alanlar['01'] ?? '')) return null
  const sonuc = { tur: 'KAREKOD', gtin: alanlar['01'], barkod: barkodNormalize(alanlar['01']), kontrolHanesiGecerli: kontrolHanesiGecerliMi(alanlar['01']) }
  for (const [ai, ad] of Object.entries(AI_ADLARI)) {
    if (ai === '01' || alanlar[ai] === undefined) continue
    if (['17', '11', '15'].includes(ai)) {
      const t = gs1Tarih(alanlar[ai])
      if (t) sonuc[ad === 'sonKullanma' ? 'sonKullanmaTarihi' : ad] = t
    } else {
      sonuc[ad] = alanlar[ai]
    }
  }
  return sonuc
}
