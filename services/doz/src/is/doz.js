// İş katmanı: gRPC isteğini doğrular, veri katmanını (depo) çağırır, cevabı proto biçimine (snake_case) çevirir.
// İş kuralları (kaydırma, erteleme sınırları, yetki matrisi) veritabanındadır; burada girdi denetimi,
// erişim kontrolü ve zamanlayıcı ayarları vardır.
import { DozHatasi } from './hatalar.js'
import { alimZamani } from './zaman.js'

const INT_UST = 2147483647

// proto int64 alanları proto-loader'da (longs: String) metin gelir.
function kimlik(deger, ad, { ust = Number.MAX_SAFE_INTEGER } = {}) {
  const n = Number(deger)
  if (!Number.isSafeInteger(n) || n <= 0 || n > ust) {
    throw new DozHatasi('GECERSIZ_ISTEK', `${ad} pozitif tam sayı olmalıdır.`)
  }
  return n
}

function aralik(deger, ad, alt, ust, varsayilan) {
  if (deger === undefined || deger === null || deger === 0) return varsayilan
  const n = Number(deger)
  if (!Number.isInteger(n) || n < alt || n > ust) {
    throw new DozHatasi('GECERSIZ_ISTEK', `${ad} ${alt}-${ust} arasında olmalıdır.`)
  }
  return n
}

export function protoDoz(d) {
  return {
    doz_id: d.dozId,
    ilac_ad: d.ilacAd,
    doz_miktari: d.dozMiktari,
    aclik_tokluk: d.aclikTokluk,
    orijinal_zaman: d.orijinalZaman,
    planlanan_zaman: d.planlananZaman,
    gerceklesen_zaman: d.gerceklesenZaman,
    durum: d.durum,
    kaydirma_dakika: d.kaydirmaDakika,
    uyari_sayisi: d.uyariSayisi,
    gecikme_dakika: d.gecikmeDakika,
  }
}

// Zamanlayıcı ve UyarilariCalistir ayarları (ortam değişkenleri, bkz. services/doz/README.md).
export function uyariAyarlari(env = process.env) {
  const sayi = (ad, varsayilan, alt, ust) => {
    const ham = env[ad]
    if (ham === undefined || ham === '') return varsayilan
    const n = Number(ham)
    if (!Number.isInteger(n) || n < alt || n > ust) throw new Error(`${ad} ${alt}-${ust} arasında tam sayı olmalıdır.`)
    return n
  }
  return {
    onceDakika: sayi('DOZ_HATIRLATMA_ONCE_DK', 5, 0, 60),
    toleransDakika: sayi('DOZ_TOLERANS_DK', 30, 1, 240),
    uyariAraligiDakika: sayi('DOZ_UYARI_ARALIGI_DK', 15, 1, 240),
    maxUyari: sayi('DOZ_MAX_UYARI', 3, 1, 5),
  }
}

export function dozIsleriOlustur(depo, ayarlar = uyariAyarlari()) {
  async function erisimDenetle(hastaId, kullaniciId) {
    // Önce varlık: olmayan hasta herkes için 404 (ADMIN ve diğerleri aynı cevabı alır).
    const { erisim, hastaVar } = await depo.hastaErisimi(hastaId, kullaniciId)
    if (!hastaVar) throw new DozHatasi('HASTA_BULUNAMADI', 'Hasta bulunamadı.')
    if (!erisim) throw new DozHatasi('YETKI_YOK', 'Bu hastanın doz bilgilerini görme yetkiniz yok.')
  }

  return {
    async ping() {
      try {
        await depo.saglik()
        return { durum: 'hazir' }
      } catch {
        return { durum: 'veritabani-yok' }
      }
    },

    async dozAlindi(istek) {
      const dozId = kimlik(istek.doz_id, 'doz_id')
      const kullaniciId = kimlik(istek.isaretleyen_id, 'isaretleyen_id', { ust: INT_UST })
      const zaman = alimZamani(istek.zaman_iso)
      // Hatırlatma/uyarı turuyla aynı tolerans (DOZ_TOLERANS_DK): GEC_ALINDI eşiği ikisinde aynı kalır.
      return depo.dozAlindi({ dozId, kullaniciId, zaman, toleransDakika: ayarlar.toleransDakika })
    },

    async dozErtele(istek) {
      const dozId = kimlik(istek.doz_id, 'doz_id')
      const kullaniciId = kimlik(istek.kullanici_id, 'kullanici_id', { ust: INT_UST })
      const dakika = aralik(istek.dakika, 'dakika', 5, 120, 15)
      const { yeniZaman, mesaj } = await depo.dozErtele({ dozId, kullaniciId, dakika })
      return { yeni_zaman_iso: yeniZaman, mesaj }
    },

    async bugunkuDozlar(istek) {
      const hastaId = kimlik(istek.hasta_id, 'hasta_id', { ust: INT_UST })
      const kullaniciId = kimlik(istek.kullanici_id, 'kullanici_id', { ust: INT_UST })
      await erisimDenetle(hastaId, kullaniciId)
      return { dozlar: (await depo.bugunkuDozlar(hastaId)).map(protoDoz) }
    },

    async dozGecmisi(istek) {
      const hastaId = kimlik(istek.hasta_id, 'hasta_id', { ust: INT_UST })
      const kullaniciId = kimlik(istek.kullanici_id, 'kullanici_id', { ust: INT_UST })
      const gun = aralik(istek.gun, 'gun', 1, 90, 30)
      await erisimDenetle(hastaId, kullaniciId)
      return { dozlar: (await depo.dozGecmisi(hastaId, gun)).map(protoDoz) }
    },

    // Hatırlatma + tekrarlayan uyarı turu. Zamanlayıcı ve UyarilariCalistir (ADMIN) aynı yolu kullanır.
    async uyariTuru() {
      const { hatirlatma, uyari, kacirilan } = await depo.uyariTuru(ayarlar)
      return { yeni: hatirlatma + uyari, hatirlatma, uyari, kacirilan }
    },
  }
}
