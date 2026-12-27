// İş katmanı: ilaç tanıma (barkod / karekod / fotoğraf) ve resmi prospektüsün AI özeti.
// Akış (kamera sayfası public/kamera.html):
//   1) Telefon kamerası barkodu veya karekodu cihazda okur -> POST /oku (veya GET /barkod/{barkod})
//   2) Okunamazsa fotoğraf çekilir -> POST /gorsel (AI kutudaki barkod rakamlarını / ilaç adını okur, Google Lens gibi)
//   3) Bulunan ilaç için GET /ilac/{id}/ozet -> sade özet + sesliMetin (tarayıcı Türkçe sesle okur)
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ServisHatasi } from './hatalar.js'
import { kimlik, metin, secenek, tarih, trTarih } from './dogrula.js'
import { kodCoz } from './gs1.js'
import { UYARI_METNI, fdaKaynakHazirla, fdaKuralOzeti, kaynakHazirla, kuralOzeti, ozettenProspektus, sesliMetin, uretilmisKaynakMi } from './ozet.js'

export const AYAR = {
  servisAdi: 'IlacTanimaServisi',
  logAdi: 'ilac-tanima',
  sahip: 'Atanmadi',
  govdeSiniri: (yol) => (yol === '/gorsel' ? 7 * 1024 * 1024 : yol.startsWith('/yonetim/') ? 2 * 1024 * 1024 : 16 * 1024),
}

const GORSEL_EN_COK = 5 * 1024 * 1024 // AI görsel sınırı (çözülmüş bayt)
const IMZALAR = {
  'image/jpeg': [0xff, 0xd8, 0xff],
  'image/png': [0x89, 0x50, 0x4e, 0x47],
  'image/gif': [0x47, 0x49, 0x46],
  'image/webp': [0x52, 0x49, 0x46, 0x46],
}

const KAMERA_SAYFASI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'public', 'kamera.html')
const KAMERA_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"

export const istanbulBugun = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' })
const gunFark = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000)

// Okunan kod için kullanıcı uyarıları (son kullanma, kontrol hanesi).
export function okumaUyarilari(coz, bugun) {
  const u = []
  if (coz.sonKullanmaTarihi) {
    const kalan = gunFark(bugun, coz.sonKullanmaTarihi)
    if (kalan < 0) {
      u.push({ kod: 'SKT_GECMIS', seviye: 'KRITIK', mesaj: `Son kullanma tarihi ${trTarih(coz.sonKullanmaTarihi)} geçmiş. Bu ilacı kullanmayın; eczanenize danışın.` })
    } else if (kalan <= 30) {
      u.push({ kod: 'SKT_YAKLASIYOR', seviye: 'UYARI', mesaj: `Son kullanma tarihine ${kalan} gün kaldı (${trTarih(coz.sonKullanmaTarihi)}).` })
    }
  }
  // Katalog eşleşmesi kesin ise kontrol hanesi uyarısı kullanıcıyı yanıltır
  // (örnek veri / TİTCK aktarımı). Uyarı yalnız katalogda bulunamayan taramada anlamlıdır.
  if (!coz.kontrolHanesiGecerli && coz.katalogEslesmesi !== true) {
    u.push({ kod: 'KONTROL_HANESI', seviye: 'BILGI', mesaj: 'Barkodun kontrol hanesi tutmuyor; kutudaki ilaç adıyla karşılaştırın.' })
  }
  return u
}

export function gorselCoz(govde) {
  let mimeType = govde.mimeType
  let veri = govde.gorsel
  if (typeof veri !== 'string' || veri.length < 100) throw new ServisHatasi('GECERSIZ_ISTEK', 'gorsel base64 kodlu bir fotoğraf (veya data URL) olmalıdır.')
  const m = veri.match(/^data:([\w/+.-]+);base64,(.*)$/s)
  if (m) {
    mimeType = m[1]
    veri = m[2]
  }
  if (!IMZALAR[mimeType]) throw new ServisHatasi('DESTEKLENMEYEN_GORSEL', 'Fotoğraf JPEG, PNG, WEBP veya GIF olmalıdır.')
  veri = veri.replace(/\s/g, '')
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(veri)) throw new ServisHatasi('GECERSIZ_ISTEK', 'gorsel geçerli base64 değil.')
  const bayt = Buffer.from(veri, 'base64')
  if (bayt.length > GORSEL_EN_COK) throw new ServisHatasi('GECERSIZ_ISTEK', 'Fotoğraf 5 MB sınırını aşıyor; daha küçük çözünürlükle çekin.')
  if (!IMZALAR[mimeType].every((b, i) => bayt[i] === b)) {
    throw new ServisHatasi('DESTEKLENMEYEN_GORSEL', 'Fotoğraf içeriği belirtilen türle uyuşmuyor.')
  }
  return { base64: veri, mimeType }
}

export function islerOlustur({ depo, ai = null, bugun = istanbulBugun, fda = null, kubkt = null }) {
  let kameraHtml = null

  async function logla(kayit) {
    try {
      await depo.tanimaLogla(kayit)
    } catch {
      // denetim kaydı yazılamasa da kullanıcı yanıtı engellenmez
    }
  }

  async function koddanIlac({ kullanici, coz, yontem, okunan, requestId }) {
    const ilac = await depo.barkodla(coz.barkod, coz.gtin)
    await logla({ kullaniciId: kullanici.id, yontem, okunan, ilacId: ilac?.ilacId ?? null, basarili: Boolean(ilac), korelasyonId: requestId })
    if (!ilac) throw new ServisHatasi('ILAC_BULUNAMADI', `${coz.barkod} barkodlu ilaç katalogda yok. Kutudaki ilaç adını arayabilirsiniz.`)
    return {
      okunan: coz,
      ilac,
      uyarilar: okumaUyarilari({ ...coz, katalogEslesmesi: true }, bugun()),
      ozetYolu: `/api/ilac-tanima/ilac/${ilac.ilacId}/ozet`,
    }
  }

  return {
    async saglik() {
      const s = await depo.saglik()
      return { ...s, ai: ai ? 'hazir' : 'kapali', ...(ai ? { model: ai.model } : {}) }
    },

    kamera() {
      kameraHtml ??= fs.readFileSync(KAMERA_SAYFASI, 'utf8')
      return { html: kameraHtml, csp: KAMERA_CSP }
    },

    // Elle girilen veya tarayıcının okuduğu düz barkod.
    async barkod({ kullanici, barkod, requestId }) {
      if (!/^\d{8,14}$/.test(barkod)) throw new ServisHatasi('GECERSIZ_BARKOD', 'Barkod 8-14 haneli rakamlardan oluşmalıdır.')
      const coz = kodCoz(barkod)
      return koddanIlac({ kullanici, coz, yontem: 'BARKOD', okunan: barkod, requestId })
    },

    // Kameranın okuduğu ham metin: düz barkod veya karekod (GS1 DataMatrix).
    async oku({ kullanici, govde, requestId }) {
      const ham = metin(govde.kod, 'kod', { enCok: 200 })
      const coz = kodCoz(govde.kod)
      if (!coz) {
        await logla({ kullaniciId: kullanici.id, yontem: 'KAREKOD', okunan: ham.slice(0, 80), ilacId: null, basarili: false, korelasyonId: requestId })
        throw new ServisHatasi('TANINAMADI', 'Okunan kod bir ilaç barkodu veya karekodu değil.')
      }
      return koddanIlac({ kullanici, coz, yontem: coz.tur, okunan: coz.gtin, requestId })
    },

    // Google Lens benzeri: fotoğraftan barkod rakamları / karekod / ilaç adı.
    async gorsel({ kullanici, govde, requestId }) {
      if (!ai) {
        throw new ServisHatasi('AI_KAPALI', 'Fotoğraftan tanıma şu an kapalı. Barkodu veya karekodu kameraya okutun ya da barkodu elle girin.')
      }
      const g = gorselCoz(govde)
      const okunan = await ai.gorselOku(g)
      if (!okunan.ilacMi) {
        await logla({ kullaniciId: kullanici.id, yontem: 'GORSEL', okunan: null, ilacId: null, basarili: false, korelasyonId: requestId })
        throw new ServisHatasi('TANINAMADI', 'Fotoğrafta ilaç kutusu bulunamadı. Kutunun ön yüzünü veya barkodunu net çekin.')
      }
      for (const kod of [okunan.gtin, okunan.barkod].filter(Boolean)) {
        const coz = kodCoz(kod)
        const ilac = coz ? await depo.barkodla(coz.barkod, coz.gtin) : null
        if (ilac) {
          await logla({ kullaniciId: kullanici.id, yontem: 'GORSEL', okunan: kod, ilacId: ilac.ilacId, basarili: true, korelasyonId: requestId })
          return { eslesme: 'BARKOD', okunan, ilac, adaylar: [], ozetYolu: `/api/ilac-tanima/ilac/${ilac.ilacId}/ozet` }
        }
      }
      const adaylar = okunan.ilacAdi ? await depo.adlaAra(okunan.ilacAdi, okunan.doz) : []
      const tek = adaylar.length === 1 ? adaylar[0] : null
      await logla({
        kullaniciId: kullanici.id,
        yontem: 'GORSEL',
        okunan: okunan.ilacAdi ? `ad:${okunan.ilacAdi}`.slice(0, 80) : null,
        ilacId: tek?.ilacId ?? null,
        basarili: adaylar.length > 0,
        korelasyonId: requestId,
      })
      return {
        eslesme: tek ? 'AD' : adaylar.length ? 'ADAYLAR' : 'YOK',
        okunan,
        ilac: tek,
        adaylar,
        ozetYolu: tek ? `/api/ilac-tanima/ilac/${tek.ilacId}/ozet` : null,
        mesaj: tek
          ? null
          : adaylar.length
            ? 'Birden fazla ilaç eşleşti; doğru olanı seçin.'
            : `"${okunan.ilacAdi ?? 'İlaç'}" katalogda bulunamadı. Barkodu okutmayı deneyin.`,
      }
    },

    async ara({ sorgu }) {
      const q = metin(sorgu.get('ad'), 'ad', { enAz: 2, enCok: 60 })
      return { ilaclar: await depo.adlaAra(q, null) }
    },

    // Resmi prospektüsün sade özeti (+ sesli okuma metni). Önbellek anahtarı: kaynak SHA-256 + model.
    async ozet({ kullanici, ilacId, sorgu }) {
      const id = kimlik(ilacId, 'ilacId')
      const yenile = sorgu.get('yenile') === 'true'
      if (yenile && kullanici.rol !== 'ADMIN') throw new ServisHatasi('YETKI_YOK', 'Özeti yeniden üretmek yalnız ADMIN rolüne açıktır.')
      const ilac = await depo.ilacGetir(id)
      if (!ilac) throw new ServisHatasi('ILAC_BULUNAMADI', 'İlaç bulunamadı.')
      let { belge, prospektus } = await depo.prospektusKaynaklari(id)
      if (!belge && typeof kubkt === 'function') {
        try {
          const resmi = await kubkt(ilac)
          if (resmi?.metin?.length >= 50 && typeof depo.belgeSistemKaydet === 'function') {
            const sha256 = createHash('sha256').update(resmi.metin, 'utf8').digest('hex')
            await depo.belgeSistemKaydet({
              ilacId: id,
              belgeTuru: resmi.belgeTuru === 'KUB' ? 'KUB' : 'KT',
              kaynakUrl: resmi.kaynakUrl ?? null,
              belgeTarihi: resmi.belgeTarihi ?? null,
              metin: resmi.metin,
              sha256,
            })
            ;({ belge, prospektus } = await depo.prospektusKaynaklari(id))
          }
        } catch (e) {
          console.error(JSON.stringify({ servis: 'ilac-tanima', olay: 'kubkt-belge', ilacId: id, hata: e?.message }))
        }
      }
      if (!belge && !prospektus && !yenile && typeof depo.sonOzetGetir === 'function') {
        const eski = await depo.sonOzetGetir(id)
        const satir = eski ? ozettenProspektus(eski) : null
        if (satir && typeof depo.prospektusYoksaKaydet === 'function') {
          await depo.prospektusYoksaKaydet(id, satir)
          ;({ belge, prospektus } = await depo.prospektusKaynaklari(id))
        }
      }
      if (!belge && prospektus && uretilmisKaynakMi(prospektus.kaynak) && !yenile) {
        const tam = typeof depo.sonOzetGetir === 'function' ? await depo.sonOzetGetir(id) : null
        const ozet = tam || kuralOzeti(prospektus)
        const kaynak = kaynakHazirla({ belge: null, prospektus })
        const { metin: _metin, ...kaynakBilgisi } = kaynak
        return {
          ilac,
          kaynak: kaynakBilgisi,
          ozet,
          sesliMetin: sesliMetin(ilac.ad, ozet),
          uyari: UYARI_METNI,
          uretim: { yontem: tam ? 'AI' : 'KURAL', model: null, onbellek: true },
        }
      }
      let kaynak = kaynakHazirla({ belge, prospektus })
      let fdaKaynak = null
      if (!kaynak && typeof fda === 'function') {
        fdaKaynak = await fda(ilac)
        if (fdaKaynak) kaynak = fdaKaynakHazirla(fdaKaynak)
      }
      if (!kaynak) {
        throw new ServisHatasi('PROSPEKTUS_YOK', `${ilac.ad} için kayıtlı kullanma talimatı veya OpenFDA etiketi yok. Özet, kaynak metin olmadan üretilmez.`)
      }

      let ozet = null
      let uretim = null
      if (ai) {
        const onbellek = yenile ? null : await depo.ozetGetir(id, kaynak.sha256, ai.model)
        if (onbellek) {
          ozet = onbellek
          uretim = { yontem: 'AI', model: ai.model, onbellek: true }
        } else {
          try {
            ozet = await ai.prospektusOzetle({ ilacAd: ilac.ad, etkenMadde: ilac.etkenMadde, kaynakMetin: kaynak.metin })
            await depo.ozetKaydet(id, kaynak.sha256, ai.model, ozet)
            uretim = { yontem: 'AI', model: ai.model, onbellek: false }
          } catch (e) {
            if (!(e instanceof ServisHatasi && e.kod === 'AI_HATASI') || (!prospektus && !fdaKaynak)) throw e
            uretim = { yontem: 'KURAL', model: null, onbellek: false, not: 'AI şu an yanıt vermediği için kaynak metnin kayıtlı alanları gösteriliyor.' }
          }
        }
      }
      if (!ozet) {
        if (prospektus) {
          ozet = kuralOzeti(prospektus)
          uretim ??= { yontem: 'KURAL', model: null, onbellek: false }
        } else if (fdaKaynak) {
          ozet = fdaKuralOzeti(fdaKaynak)
          uretim ??= { yontem: 'KURAL', model: null, onbellek: false }
        } else {
          throw new ServisHatasi('AI_KAPALI', 'Resmi metnin özeti için AI gerekli ve şu an kapalı.')
        }
      }
      if (!prospektus && typeof depo.prospektusYoksaKaydet === 'function') {
        const satir = ozettenProspektus(ozet, fdaKaynak ? 'Üretilmiş özet (OpenFDA)' : 'Üretilmiş özet')
        if (satir) await depo.prospektusYoksaKaydet(id, satir)
      }
      const { metin: _metin, indications: _i, dosage: _d, ...kaynakBilgisi } = kaynak
      return { ilac, kaynak: kaynakBilgisi, ozet, sesliMetin: sesliMetin(ilac.ad, ozet), uyari: UYARI_METNI, uretim }
    },

    // ADMIN: TİTCK'ten alınan resmi KT / KÜB metnini yükler.
    async belgeYukle({ kullanici, ilacId, govde }) {
      if (kullanici.rol !== 'ADMIN') throw new ServisHatasi('YETKI_YOK', 'Resmi prospektüs belgesini yalnız ADMIN yükleyebilir.')
      const id = kimlik(ilacId, 'ilacId')
      const belgeTuru = secenek(govde.belgeTuru ?? 'KT', 'belgeTuru', ['KT', 'KUB'])
      const govdeMetni = metin(govde.metin, 'metin', { enAz: 50, enCok: 400000 })
      const kaynakUrl = metin(govde.kaynakUrl, 'kaynakUrl', { zorunlu: false, enCok: 500 })
      if (kaynakUrl && !/^https:\/\//.test(kaynakUrl)) throw new ServisHatasi('GECERSIZ_ISTEK', 'kaynakUrl https:// ile başlamalıdır.')
      const belgeTarihi = tarih(govde.belgeTarihi, 'belgeTarihi', { zorunlu: false })
      const sha256 = createHash('sha256').update(govdeMetni, 'utf8').digest('hex')
      await depo.belgeKaydet({ ilacId: id, kullaniciId: kullanici.id, belgeTuru, kaynakUrl, belgeTarihi, metin: govdeMetni, sha256 })
      return { ilacId: id, belgeTuru, karakter: govdeMetni.length, sha256, mesaj: 'Resmi belge kaydedildi; sonraki özet bu metinden üretilecek.' }
    },
  }
}
