// TİTCK KÜB/KT: portal indeksini tutar, ilaç açılınca yalnız o ürünün KT PDF'sini alır.
// Toplu PDF indirmez. Eşleşme ilaç adı + doz + form + firma iledir; barkod portalda yoktur.
import { createHash } from 'node:crypto'
import { pdfMetin } from './pdfmetin.js'

const PORTAL = 'https://www.titck.gov.tr/kubkt'
const TABLO = 'https://www.titck.gov.tr/getkubktviewdatatable'
const SAYFA = 500
const PDF_EN_COK = 12 * 1024 * 1024
const INDEKS_TAZE_MS = 7 * 24 * 60 * 60 * 1000

const TR = {
  İ: 'i', I: 'i', ı: 'i', Ş: 's', ş: 's', Ğ: 'g', ğ: 'g', Ü: 'u', ü: 'u', Ö: 'o', ö: 'o', Ç: 'c', ç: 'c',
}

export function katla(metin) {
  return String(metin ?? '')
    .replace(/[İIıŞşĞğÜüÖöÇç]/g, (h) => TR[h] ?? h)
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
}

export function adAnahtar(ad) {
  return katla(ad).replace(/[^a-z0-9]+/g, ' ').trim()
}

export function marka(ad) {
  return adAnahtar(ad).match(/[a-z]{3,}/)?.[0] ?? ''
}

export function dozImza(ad) {
  return [...katla(ad).matchAll(/(\d+(?:[.,]\d+)?)\s*(mg|mcg|mikrogram|g|ml|iu|u|%)(?![a-z])/g)].map(
    (m) => `${m[1].replace(',', '.')}${m[2]}`,
  )
}

const gucBirimi = (doz) => !doz.endsWith('ml')

// SKRS adı kutu hacmi taşır (150 ML); KÜB adı çoğu zaman taşımaz.
// Adayda olup katalogda olmayan mg dozu ayrı üründür (PAROL ile PAROL-K).
export function dozUyumlu(ilacAd, adayAd) {
  const katalog = dozImza(ilacAd)
  const aday = dozImza(adayAd)
  if (!katalog.length) return true
  const katalogKume = new Set(katalog)
  const adayKume = new Set(aday)
  if (!katalog.filter(gucBirimi).every((d) => adayKume.has(d))) return false
  if (!aday.every((d) => katalogKume.has(d))) return false
  const adayMl = aday.filter((d) => d.endsWith('ml'))
  if (adayMl.length && !adayMl.every((d) => katalogKume.has(d))) return false
  return true
}

const FORM_KELIME = {
  TABLET: ['tablet'],
  KAPSUL: ['kapsul'],
  SURUP: ['surup', 'suspansiyon', 'solusyon', 'solusyonu'],
  DAMLA: ['damla'],
  IGNE: ['enjeksiyon', 'flakon', 'infuzyon', 'kalem', 'ampul', 'igne'],
  KREM: ['krem', 'jel', 'merhem', 'pomad'],
  SPREY: ['sprey'],
}

function firmaParca(firma) {
  return adAnahtar(firma)
    .split(' ')
    .filter((p) => p.length > 2 && !/^(anonim|sirketi|sanayi|ticaret|limited|ilaclari|ilac|san|tic|ltd|sti)$/.test(p))
}

export function pdfAdresi(html) {
  const m = String(html ?? '').match(/href="(https:\/\/(?:www\.)?titck\.gov\.tr\/storage\/[^"]+)"/i)
  return m ? m[1].replace(/&amp;/g, '&') : null
}

export function guvenliBelgeUrl(url) {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && (u.hostname === 'titck.gov.tr' || u.hostname === 'www.titck.gov.tr') && u.pathname.startsWith('/storage/')
  } catch {
    return false
  }
}

export function tarihIso(ggAAyyyy) {
  const m = String(ggAAyyyy ?? '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null
}

export function satirCoz(satir) {
  const ad = String(satir?.name ?? '').trim()
  if (!ad) return null
  const ktUrl = pdfAdresi(satir.documentPathKt)
  const kubUrl = pdfAdresi(satir.documentPathKub)
  const firma = String(satir.firmName ?? '').trim() || null
  const anahtar = createHash('sha256').update(`${ad}|${firma ?? ''}|${ktUrl ?? ''}|${kubUrl ?? ''}`, 'utf8').digest('hex')
  return {
    kaynakAnahtar: anahtar,
    ad: ad.slice(0, 400),
    adAnahtar: adAnahtar(ad).slice(0, 400),
    etkenMadde: String(satir.element ?? '').trim().slice(0, 200) || null,
    firma: firma ? firma.slice(0, 250) : null,
    kubTarihi: tarihIso(satir.confirmationDateKub),
    ktTarihi: tarihIso(satir.confirmationDateKt),
    kubUrl: kubUrl && guvenliBelgeUrl(kubUrl) ? kubUrl.slice(0, 500) : null,
    ktUrl: ktUrl && guvenliBelgeUrl(ktUrl) ? ktUrl.slice(0, 500) : null,
  }
}

const AYIRT = ['plus', 'hot', 'cold', 'fort', 'sr', 'xr', 'pediatrik']

export function ayirtAnahtar(ad) {
  const kelimeler = new Set(adAnahtar(ad).split(' '))
  return AYIRT.filter((k) => kelimeler.has(k)).join(',')
}

export function eslesmeSkoru(ilac, aday) {
  const ilacMarka = marka(ilac.ad)
  const adayMarka = marka(aday.ad)
  if (!ilacMarka || ilacMarka !== adayMarka) return 0
  if (ayirtAnahtar(ilac.ad) !== ayirtAnahtar(aday.ad)) return 0
  let skor = 0.45
  const dozlar = dozImza(ilac.ad)
  if (dozlar.length) {
    if (!dozUyumlu(ilac.ad, aday.ad)) return 0
    skor += 0.3
  } else {
    skor += 0.3
  }
  const formlar = FORM_KELIME[ilac.form]
  if (formlar) {
    const adayAd = adAnahtar(aday.ad)
    if (formlar.some((k) => adayAd.includes(k))) skor += 0.15
  } else {
    skor += 0.05
  }
  const bizim = firmaParca(ilac.uretici)
  const onlar = new Set(firmaParca(aday.firma))
  if (bizim.length && onlar.size) {
    if (!bizim.some((p) => onlar.has(p))) return 0
    skor += 0.1
  }
  return Math.min(1, skor)
}

export function enIyiEslesme(ilac, adaylar) {
  const puanli = adaylar
    .map((aday) => ({ aday, skor: eslesmeSkoru(ilac, aday) }))
    .filter((x) => x.skor >= 0.75 && (x.aday.ktUrl || x.aday.kubUrl))
    .sort((a, b) => b.skor - a.skor || String(b.aday.ktTarihi ?? '').localeCompare(String(a.aday.ktTarihi ?? '')))
  if (!puanli.length) return null
  const birinci = puanli[0]
  const rakip = puanli.find((x) => x.aday.ktUrl !== birinci.aday.ktUrl && birinci.skor - x.skor < 0.05)
  if (rakip) return null
  return birinci
}

function cerezBirlestir(eski, gelen) {
  const harita = new Map()
  for (const c of eski) {
    const ad = c.split('=')[0]
    harita.set(ad, c)
  }
  for (const satir of gelen) {
    const parca = satir.split(';')[0]
    harita.set(parca.split('=')[0], parca)
  }
  return [...harita.values()]
}

export function kubktOlustur({ depo, getir = fetch, metinCikar = pdfMetin, simdi = () => Date.now() } = {}) {
  let oturum = null
  let indeksSozu = null

  async function istek(url, secenek = {}, deneme = 0) {
    if (!oturum || deneme) {
      const sayfa = await getir(PORTAL, { headers: { 'user-agent': 'Mozilla/5.0 e-ilac' }, signal: AbortSignal.timeout(20000) }).catch(async (e) => {
        if (deneme >= 2) throw e
        await new Promise((r) => setTimeout(r, 700 * (deneme + 1)))
        return getir(PORTAL, { headers: { 'user-agent': 'Mozilla/5.0 e-ilac' }, signal: AbortSignal.timeout(20000) })
      })
      if (!sayfa.ok) throw new Error(`TİTCK portalı ${sayfa.status}`)
      const cerezler = sayfa.headers.getSetCookie?.() ?? []
      const ham = cerezler.map((c) => c.split(';')[0]).find((c) => c.startsWith('XSRF-TOKEN='))?.slice(11) ?? ''
      oturum = { cerez: cerezBirlestir([], cerezler), xsrf: decodeURIComponent(ham) }
    }
    let yanit
    try {
      yanit = await getir(url, {
        ...secenek,
        headers: {
          'user-agent': 'Mozilla/5.0 e-ilac',
          referer: PORTAL,
          origin: 'https://www.titck.gov.tr',
          cookie: oturum.cerez.join('; '),
          'x-xsrf-token': oturum.xsrf,
          ...(secenek.headers ?? {}),
        },
        signal: secenek.signal ?? AbortSignal.timeout(20000),
      })
    } catch (e) {
      if (deneme < 2) {
        await new Promise((r) => setTimeout(r, 700 * (deneme + 1)))
        oturum = null
        return istek(url, secenek, deneme + 1)
      }
      throw e
    }
    if ((yanit.status === 419 || yanit.status === 401) && deneme < 2) return istek(url, secenek, deneme + 1)
    return yanit
  }

  async function tabloSayfa({ start, length, arama = '' }) {
    const yanit = await istek(TABLO, {
      method: 'POST',
      headers: {
        accept: 'application/json, text/javascript, */*; q=0.01',
        'content-type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'x-requested-with': 'XMLHttpRequest',
      },
      body: new URLSearchParams({
        draw: '1',
        start: String(start),
        length: String(length),
        'search[value]': arama,
        'search[regex]': 'false',
        'order[0][column]': '0',
        'order[0][dir]': 'asc',
      }),
    })
    if (!yanit.ok) throw new Error(`TİTCK KÜB/KT tablosu ${yanit.status}`)
    const govde = await yanit.json()
    return {
      toplam: Number(govde.recordsTotal) || 0,
      satirlar: (govde.data ?? []).map(satirCoz).filter(Boolean),
    }
  }

  async function indeksYenile() {
    const baslama = new Date()
    try {
      const ilk = await tabloSayfa({ start: 0, length: SAYFA })
      const hepsi = [...ilk.satirlar]
      for (let start = SAYFA; start < ilk.toplam; start += SAYFA) {
        await new Promise((r) => setTimeout(r, 250))
        const sayfa = await tabloSayfa({ start, length: SAYFA })
        hepsi.push(...sayfa.satirlar)
      }
      const tekil = [...new Map(hepsi.map((k) => [k.kaynakAnahtar, k])).values()]
      if (tekil.length < 1000) throw new Error(`KÜB/KT indeksi beklenenden kısa: ${tekil.length}`)
      await depo.kubktIndeksYaz(tekil)
      await depo.kubktIndeksLogla({ kayitSayisi: tekil.length, baslama, basarili: true, hata: null })
      return tekil.length
    } catch (e) {
      await depo.kubktIndeksLogla({ kayitSayisi: 0, baslama, basarili: false, hata: String(e.message ?? e).slice(0, 400) }).catch(() => {})
      throw e
    }
  }

  function indeksGerekirse() {
    if (!indeksSozu) {
      indeksSozu = (async () => {
        const durum = await depo.kubktIndeksDurum()
        if (durum.adet > 0 && durum.yasMs != null && durum.yasMs < INDEKS_TAZE_MS) return durum.adet
        return indeksYenile()
      })().finally(() => {
        indeksSozu = null
      })
    }
    return indeksSozu
  }

  async function adaylariBul(ilac) {
    const durum = await depo.kubktIndeksDurum().catch(() => ({ adet: 0 }))
    if (durum.adet > 0) {
      indeksGerekirse().catch(() => {})
      return depo.kubktAdaylar(marka(ilac.ad))
    }
    indeksGerekirse().catch(() => {})
    const doz = dozImza(ilac.ad)[0]?.replace(/[a-z%]+$/, '') ?? ''
    const arama = [marka(ilac.ad), doz].filter(Boolean).join(' ')
    const sayfa = await tabloSayfa({ start: 0, length: 25, arama })
    return sayfa.satirlar
  }

  async function pdfIndir(url) {
    if (!guvenliBelgeUrl(url)) throw new Error('Belge adresi TİTCK dışında.')
    const yanit = await getir(url, { headers: { 'user-agent': 'Mozilla/5.0 e-ilac' }, signal: AbortSignal.timeout(20000), redirect: 'follow' })
    if (!yanit.ok) throw new Error(`KT PDF ${yanit.status}`)
    const buf = Buffer.from(await yanit.arrayBuffer())
    if (buf.length > PDF_EN_COK || buf.subarray(0, 4).toString() !== '%PDF') throw new Error('KT dosyası PDF değil veya çok büyük.')
    return buf
  }

  async function getirBelge(ilac) {
    const adaylar = await adaylariBul(ilac)
    const eslesme = enIyiEslesme(ilac, adaylar)
    if (!eslesme) return null
    const kaynak = eslesme.aday
    if (kaynak.kaynakId) await depo.kubktEslesmeKaydet(ilac.ilacId, kaynak.kaynakId, eslesme.skor).catch(() => {})
    const url = kaynak.ktUrl || kaynak.kubUrl
    const tur = kaynak.ktUrl ? 'KT' : 'KUB'
    const tarih = tur === 'KT' ? kaynak.ktTarihi : kaynak.kubTarihi
    const onceki = await depo.belgeUrlIle(url)
    if (onceki?.metin?.length >= 50) {
      return { belgeTuru: tur, kaynakUrl: url, belgeTarihi: tarih, metin: onceki.metin }
    }
    const metin = await metinCikar(await pdfIndir(url))
    if (metin.length < 50) return null
    return { belgeTuru: tur, kaynakUrl: url, belgeTarihi: tarih, metin }
  }

  return { getirBelge, indeksYenile, indeksGerekirse, simdi }
}
