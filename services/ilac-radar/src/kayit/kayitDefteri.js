// Servis kayit defteri (UDDI benzeri) cekirdegi: eczane servisleri kendini yayinlar, broker il'e gore bulur.
// Kayitlar bellekte tutulur ve sure dolumuyla duser: kayit defteri bilerek DURUMLUDUR (bkz. docs/ILACRADAR.md).
// Kalici veri degildir; her eczane servisi canlilik turunda kendini yeniden yayinladigi icin kayit defteri
// yeniden basladiginda kendiliginden dolar.
const ECZANE_KODU_DESENI = /^ECZ-\d{2}-\d{3}$/
export const AZAMI_KAYIT = 1000

export class KayitHatasi extends Error {
  constructor(durum, kod, mesaj) {
    super(mesaj)
    this.durum = durum
    this.kod = kod
  }
}

// Il karsilastirma anahtari: buyuk-kucuk harf ve Turkce karakter farkini yok sayar (Izmir = İzmir = IZMIR).
export function ilAnahtari(deger) {
  return String(deger)
    .trim()
    .toLocaleLowerCase('tr-TR')
    .replaceAll('ı', 'i')
    .replaceAll('ş', 's')
    .replaceAll('ğ', 'g')
    .replaceAll('ü', 'u')
    .replaceAll('ö', 'o')
    .replaceAll('ç', 'c')
}

function metin(deger, ad, azami) {
  if (typeof deger !== 'string' || deger.trim() === '' || deger.length > azami) {
    throw new KayitHatasi(400, 'GECERSIZ_ISTEK', `${ad} zorunludur (en fazla ${azami} karakter).`)
  }
  return deger.trim()
}

function eczaneKoduDogrula(kod) {
  if (typeof kod !== 'string' || !ECZANE_KODU_DESENI.test(kod)) {
    throw new KayitHatasi(400, 'GECERSIZ_ISTEK', 'eczaneKodu ECZ-xx-xxx bicimde olmalidir.')
  }
  return kod
}

function adresDogrula(adres) {
  let url
  try {
    url = new URL(metin(adres, 'adres', 200))
  } catch (e) {
    if (e instanceof KayitHatasi) throw e
    throw new KayitHatasi(400, 'GECERSIZ_ISTEK', 'adres gecerli bir http(s) adresi olmalidir.')
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new KayitHatasi(400, 'GECERSIZ_ISTEK', 'adres kullanici bilgisi icermeyen bir http(s) adresi olmalidir.')
  }
  return url.href
}

// omurMs: son canlilik bildiriminden sonra kaydin gecerli kaldigi sure. simdi: test icin saat.
export function kayitDefteriOlustur({ omurMs = 15000, simdi = Date.now } = {}) {
  const kayitlar = new Map() // eczaneKodu -> { eczaneKodu, il, ilce, adres, bitis }

  function suresiDolanlariAt() {
    const an = simdi()
    for (const [kod, k] of kayitlar) if (k.bitis <= an) kayitlar.delete(kod)
  }

  const disaVer = ({ eczaneKodu, il, ilce, adres }) => ({ eczaneKodu, il, ilce, adres })

  return {
    // Donus: { kayit, yeni }
    yayinla(girdi) {
      if (girdi === null || typeof girdi !== 'object') throw new KayitHatasi(400, 'GECERSIZ_ISTEK', 'Govde bir JSON nesnesi olmalidir.')
      const kayit = {
        eczaneKodu: eczaneKoduDogrula(girdi.eczaneKodu),
        il: metin(girdi.il, 'il', 40),
        ilce: metin(girdi.ilce, 'ilce', 60),
        adres: adresDogrula(girdi.adres),
      }
      suresiDolanlariAt()
      const yeni = !kayitlar.has(kayit.eczaneKodu)
      if (yeni && kayitlar.size >= AZAMI_KAYIT) throw new KayitHatasi(503, 'KAYIT_DOLU', 'Kayit defteri dolu.')
      kayitlar.set(kayit.eczaneKodu, { ...kayit, bitis: simdi() + omurMs })
      return { kayit: disaVer(kayit), yeni }
    },
    // Kayit yoksa (veya suresi dolduysa) false: eczane servisi kendini yeniden yayinlar.
    canlilik(eczaneKodu) {
      suresiDolanlariAt()
      const k = kayitlar.get(eczaneKoduDogrula(eczaneKodu))
      if (!k) return false
      k.bitis = simdi() + omurMs
      return true
    },
    kaldir(eczaneKodu) {
      return kayitlar.delete(eczaneKoduDogrula(eczaneKodu))
    },
    // il (Turkce karakter/harf boyutundan bagimsiz) veya eczaneKodu ile arar; ikisi de verilirse ikisi de eslesmelidir.
    bul({ il, eczaneKodu } = {}) {
      if (il === undefined && eczaneKodu === undefined) {
        throw new KayitHatasi(400, 'GECERSIZ_ISTEK', 'il veya eczaneKodu verilmelidir.')
      }
      const ilAnahtar = il === undefined ? null : ilAnahtari(metin(il, 'il', 40))
      if (eczaneKodu !== undefined) eczaneKoduDogrula(eczaneKodu)
      suresiDolanlariAt()
      return [...kayitlar.values()]
        .filter((k) => (ilAnahtar === null || ilAnahtari(k.il) === ilAnahtar) && (eczaneKodu === undefined || k.eczaneKodu === eczaneKodu))
        .map(disaVer)
        .sort((a, b) => a.eczaneKodu.localeCompare(b.eczaneKodu))
    },
    sayi() {
      suresiDolanlariAt()
      return kayitlar.size
    },
  }
}
