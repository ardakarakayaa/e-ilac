// Prospektüs özeti yardımcıları: kaynak metni hazırlama (SHA-256 ile), AI yokken kural tabanlı özet ve
// sesli okuma metni. Sesli metin modelden değil, doğrulanmış özet alanlarından sabit kalıpla üretilir.
import { createHash } from 'node:crypto'

export const KAYNAK_SINIRI = 60000 // modele gönderilen en uzun resmi metin (karakter)

const AC_TOK = { AC: 'Aç karnına alınır.', TOK: 'Tok karnına, yemekle birlikte alınır.', FARKETMEZ: 'Aç ya da tok alınabilir.' }

export const UYARI_METNI =
  'Bu özet ilacın resmi prospektüs bilgisinden otomatik çıkarılmıştır ve tıbbi tavsiye değildir. Dozu doktorunuz belirler; tereddüt ederseniz doktorunuza veya eczacınıza danışın.'

// Resmi belge (KT/KÜB) varsa o, yoksa dbo.Prospektus satırı özetlenir.
export function kaynakHazirla({ belge, prospektus }) {
  if (belge?.metin) {
    const metin = belge.metin.slice(0, KAYNAK_SINIRI)
    return {
      tur: belge.belgeTuru, // KT | KUB
      aciklama: belge.belgeTuru === 'KT' ? 'TİTCK onaylı Kullanma Talimatı' : 'TİTCK onaylı Kısa Ürün Bilgisi',
      url: belge.kaynakUrl ?? null,
      tarih: belge.belgeTarihi ?? null,
      kisaltildi: belge.metin.length > KAYNAK_SINIRI,
      metin,
      sha256: createHash('sha256').update(metin, 'utf8').digest('hex'),
    }
  }
  if (prospektus) {
    const metin = [
      `Endikasyon: ${prospektus.endikasyon}`,
      `Kullanım şekli: ${prospektus.kullanimSekli}`,
      `Aç / tok: ${prospektus.aclikTokluk}`,
      prospektus.yanEtkiler ? `Yan etkiler: ${prospektus.yanEtkiler}` : null,
      prospektus.uyarilar ? `Uyarılar: ${prospektus.uyarilar}` : null,
    ]
      .filter(Boolean)
      .join('\n')
    return {
      tur: 'PROSPEKTUS_OZETI',
      aciklama: `Kayıtlı prospektüs özeti (kaynak: ${prospektus.kaynak})`,
      url: null,
      tarih: prospektus.guncellemeTarihi ?? null,
      kisaltildi: false,
      metin,
      sha256: createHash('sha256').update(metin, 'utf8').digest('hex'),
    }
  }
  return null
}

const parcala = (metin, ayrac) =>
  (metin ?? '')
    .split(ayrac)
    .map((s) => s.trim().replace(/\.$/, ''))
    .filter(Boolean)
    .map((s) => `${s}.`)

// OpenFDA metninden, yorum eklemeden kısa alanlar. İngilizce kaynak olduğu için açıklamada belirtilir.
export function fdaKuralOzeti(fda) {
  return {
    neIcinKullanilir: fda.indications || null,
    nasilKullanilir: fda.dosage || null,
    acTok: 'BELIRTILMEMIS',
    onemliUyarilar: [],
    sikYanEtkiler: [],
    kimlerKullanmamali: [],
    hemenDoktoraBasvurun: [],
    etkilesimler: [],
    saklama: null,
  }
}

export function fdaKaynakHazirla(fda) {
  const metin = fda.metin.slice(0, KAYNAK_SINIRI)
  return {
    tur: 'OPENFDA',
    aciklama: 'OpenFDA etiket özeti (İngilizce kaynak; yerel prospektüs kaydı yok)',
    url: fda.url ?? null,
    tarih: null,
    kisaltildi: fda.metin.length > KAYNAK_SINIRI,
    metin,
    sha256: createHash('sha256').update(metin, 'utf8').digest('hex'),
    indications: fda.indications ?? null,
    dosage: fda.dosage ?? null,
  }
}

const kes = (deger, enCok) => {
  const t = String(deger ?? '').trim()
  return t ? t.slice(0, enCok) : null
}

export function uretilmisKaynakMi(kaynak) {
  return /üretilmiş|uretilmis|openfda/i.test(String(kaynak || ''))
}

// Üretilmiş özeti dbo.Prospektus satırına çevirir. Resmi TİTCK kaydı değildir.
export function ozettenProspektus(ozet, kaynakAd = 'Üretilmiş özet') {
  const endikasyon = kes(ozet?.neIcinKullanilir, 1000)
  const kullanim = kes(ozet?.nasilKullanilir, 1000)
  if (!endikasyon && !kullanim) return null
  const acTok = ['AC', 'TOK', 'FARKETMEZ', 'BELIRTILMEMIS'].includes(ozet?.acTok) ? ozet.acTok : 'BELIRTILMEMIS'
  return {
    endikasyon: endikasyon || kullanim,
    kullanimSekli: kullanim || endikasyon,
    aclikTokluk: acTok,
    yanEtkiler: kes((ozet?.sikYanEtkiler || []).filter(Boolean).join(', '), 1000),
    uyarilar: kes((ozet?.onemliUyarilar || []).filter(Boolean).join(' '), 1000),
    kaynak: kes(kaynakAd, 200) || 'Üretilmiş özet',
  }
}

// AI kapalıyken veya başarısızken: dbo.Prospektus alanlarından doğrudan özet (yorum eklemez).
export function kuralOzeti(prospektus) {
  return {
    neIcinKullanilir: prospektus.endikasyon ?? null,
    nasilKullanilir: prospektus.kullanimSekli ?? null,
    acTok: ['AC', 'TOK', 'FARKETMEZ', 'BELIRTILMEMIS'].includes(prospektus.aclikTokluk) ? prospektus.aclikTokluk : 'BELIRTILMEMIS',
    onemliUyarilar: parcala(prospektus.uyarilar, /(?<=\.)\s+/).slice(0, 5),
    sikYanEtkiler: parcala(prospektus.yanEtkiler, /,|(?<=\.)\s+/).slice(0, 6),
    kimlerKullanmamali: [],
    hemenDoktoraBasvurun: [],
    etkilesimler: [],
    saklama: null,
  }
}

const cumle = (s) => (s ? (/[.!?]$/.test(s) ? s : `${s}.`) : null)
const virgulle = (l) => l.map((x) => x.replace(/\.$/, '')).join(', ')

// Telefonda sesli okunacak metin (Web Speech API, tr-TR). Kısa ve sıralı.
export function sesliMetin(ilacAd, ozet) {
  const p = [`${ilacAd}.`]
  if (ozet.neIcinKullanilir) p.push(`Ne için kullanılır: ${cumle(ozet.neIcinKullanilir)}`)
  if (ozet.nasilKullanilir) p.push(`Nasıl kullanılır: ${cumle(ozet.nasilKullanilir)}`)
  if (AC_TOK[ozet.acTok]) p.push(AC_TOK[ozet.acTok])
  if (ozet.onemliUyarilar.length) p.push(`Dikkat: ${ozet.onemliUyarilar.map(cumle).join(' ')}`)
  if (ozet.kimlerKullanmamali.length) p.push(`Şu durumlarda kullanmayın: ${virgulle(ozet.kimlerKullanmamali)}.`)
  if (ozet.sikYanEtkiler.length) p.push(`Sık görülen yan etkiler: ${virgulle(ozet.sikYanEtkiler)}.`)
  if (ozet.hemenDoktoraBasvurun.length) p.push(`Şunlar olursa hemen doktora başvurun: ${virgulle(ozet.hemenDoktoraBasvurun)}.`)
  p.push(UYARI_METNI)
  return p.join(' ')
}
