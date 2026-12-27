// Prospektüs HTTP uygulaması. sorgu/openFda enjekte edilir: gerçek -> db.js + FDA, test -> sahte.
import express from 'express'

const AC_TOK = { AC: 'Aç karnına', TOK: 'Tok karnına', FARKETMEZ: 'Aç veya tok fark etmez', BELIRTILMEMIS: 'Kaynakta belirtilmemiş' }

const TAKMA = {
  parasetamol: 'acetaminophen',
  paracetamol: 'acetaminophen',
  amoksisilin: 'amoxicillin',
  'asetilsalisilik asit': 'aspirin',
  'acetylsalicylic acid': 'aspirin',
  colecalciferol: 'cholecalciferol',
  adrenalin: 'epinephrine',
  adrenaline: 'epinephrine',
  noradrenalin: 'norepinephrine',
  noradrenaline: 'norepinephrine',
  salbutamol: 'albuterol',
  lignocaine: 'lidocaine',
  diklofenak: 'diclofenac',
}

export function sec(ilac, soru) {
  const s = soru.toLocaleLowerCase('tr-TR')
  const parca = []
  if (/yan etki|zarar|bulant|baş dön|bas don/.test(s)) parca.push(`Yan etki: ${ilac.YanEtkiler || 'Kayıt yok.'}`)
  if (/(^|[^a-zçğıöşü])(aç|tok)([^a-zçğıöşü]|$)|yemek|mide|greyfurt|açlık|tokluk|aç karn|tok karn/.test(s)) {
    parca.push(`Aç veya tok: ${AC_TOK[ilac.AclikTokluk] || ilac.AclikTokluk}`)
  }
  if (/saat|ne zaman|zaman|unut/.test(s)) parca.push(`Ne zaman: ${ilac.KullanimSekli}`)
  if (/neden|niye|ne için|ne icin|hangi|kimler|endik|hastal|kullanılır|kullanilir/.test(s)) {
    parca.push(`Hangi durumda: ${ilac.Endikasyon}`)
  }
  if (!parca.length) {
    parca.push(`Hangi durumda: ${ilac.Endikasyon}`)
    parca.push(`Ne zaman: ${ilac.KullanimSekli}`)
    parca.push(`Aç veya tok: ${AC_TOK[ilac.AclikTokluk] || ilac.AclikTokluk}`)
  }
  parca.push(`Uyarı: ${ilac.Uyarilar || 'Kayıt yok.'}`)
  return parca
}

export function yerelProspektusVar(ilac) {
  return Boolean(ilac?.Endikasyon || ilac?.KullanimSekli || ilac?.YanEtkiler || ilac?.Uyarilar || ilac?.AclikTokluk)
}

function fdaAlan(fdaOzet) {
  if (!fdaOzet) return null
  if (typeof fdaOzet === 'string') return { metin: fdaOzet }
  return fdaOzet
}

export function fdaSec(fdaOzet, soru) {
  const kaynak = fdaAlan(fdaOzet)
  if (!kaynak?.metin && !kaynak?.indications && !kaynak?.dosage) return []
  const s = soru.toLocaleLowerCase('tr-TR')
  const parca = ['Yerel prospektüs kaydı yok. Yanıt OpenFDA etiket özetinden üretildi (İngilizce kaynak).']
  if (/yan etki|zarar|bulant|baş dön|bas don/.test(s) && kaynak.adverse) parca.push(`Yan etki: ${kaynak.adverse}`)
  else if (/uyarı|uyari|dikkat/.test(s) && kaynak.warnings) parca.push(`Uyarı: ${kaynak.warnings}`)
  else if (/nasıl kullanılır|nasil kullanilir|nasıl alın|nasil alin|doz|kaç kez|kac kez|saat|ne zaman|aç karn|ac karn|tok karn/.test(s) && kaynak.dosage) {
    parca.push(`Kullanım: ${kaynak.dosage}`)
  } else if (kaynak.indications) parca.push(`Hangi durumda: ${kaynak.indications}`)
  else parca.push(kaynak.metin)
  return parca
}

async function etiketCek(ad) {
  const url = `https://api.fda.gov/drug/label.json?search=openfda.generic_name:"${encodeURIComponent(ad)}"&limit=1`
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 8000)
  try {
    const res = await fetch(url, { signal: ctrl.signal })
    if (!res.ok) return null
    const data = await res.json()
    const hit = data.results?.[0]
    if (!hit) return null
    const indications = (hit.indications_and_usage?.[0] || '').slice(0, 700)
    const dosage = (hit.dosage_and_administration?.[0] || '').slice(0, 700)
    const warnings = (hit.warnings?.[0] || hit.boxed_warning?.[0] || '').slice(0, 500)
    const adverse = (hit.adverse_reactions?.[0] || '').slice(0, 500)
    const metin = [indications, dosage, warnings, adverse].filter(Boolean).join('\n').slice(0, 1400)
    if (!metin) return null
    return { indications, dosage, warnings, adverse, metin }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export async function openFda(etken) {
  const ham = String(etken || '').trim()
  if (ham.length < 3) return null
  const adaylar = [ham]
  const takma = TAKMA[ham.toLocaleLowerCase('en-US')]
  if (takma) adaylar.push(takma)
  for (const ad of adaylar) {
    const hit = await etiketCek(ad)
    if (hit) return hit
  }
  return null
}

async function turkceYanit(turkce, ilac, soru, kaynakMetin) {
  if (typeof turkce !== 'function' || !kaynakMetin) return null
  for (let deneme = 0; deneme < 2; deneme += 1) {
    try {
      const cevap = await turkce({ ilacAd: ilac.Ad, soru, kaynakMetin })
      if (typeof cevap === 'string' && cevap.trim()) return cevap.trim()
    } catch {
      // ikinci deneme veya yedek
    }
  }
  return null
}

function fdaKaynakMetin(fdaKaynak) {
  if (!fdaKaynak) return ''
  return [fdaKaynak.indications, fdaKaynak.dosage, fdaKaynak.warnings, fdaKaynak.adverse, fdaKaynak.metin]
    .filter(Boolean)
    .join('\n')
}

export function uygulamaOlustur({ sorgu, sql, fda = openFda, turkce = null } = {}) {
  if (!sorgu || !sql) throw new Error('uygulamaOlustur: sorgu ve sql gerekli.')
  const app = express()
  app.use(express.json())

  app.get('/saglik', async (_req, res) => {
    try {
      await sorgu('SELECT 1 AS tamam')
      res.json({ durum: 'hazir', veritabani: 'bagli' })
    } catch {
      res.status(503).json({ durum: 'hazir degil', veritabani: 'yok' })
    }
  })

  app.post('/sohbet', async (req, res) => {
    const ilacId = Number(req.body.ilacId ?? req.body.ilac_id)
    const barkod = typeof req.body.barkod === 'string' ? req.body.barkod.trim() : ''
    const soru = String(req.body.soru || '').trim()
    const kullaniciId = Number(req.headers['x-kullanici-id'])
    if ((!ilacId && !barkod) || !soru) {
      res.status(400).json({ mesaj: 'İlaç (ilacId veya barkod) ve soru gerekli.' })
      return
    }
    if (!Number.isInteger(kullaniciId) || kullaniciId < 1) {
      res.status(401).json({ kod: 'KIMLIK_YOK', mesaj: 'Kimlik bilgisi yok; istek gateway üzerinden gelmelidir.' })
      return
    }
    try {
      const found = await sorgu(
        `SELECT i.IlacId, i.Ad, i.Barkod, e.Ad AS EtkenMadde,
                p.Endikasyon, p.KullanimSekli, p.AclikTokluk, p.YanEtkiler, p.Uyarilar, p.Kaynak
         FROM dbo.Ilac i
         JOIN dbo.EtkenMadde e ON e.EtkenMaddeId = i.EtkenMaddeId
         LEFT JOIN dbo.Prospektus p ON p.IlacId = i.IlacId
         WHERE (@barkod <> '' AND i.Barkod = @barkod)
            OR (@barkod = '' AND @ilacId > 0 AND i.IlacId = @ilacId)`,
        {
          ilacId: [sql.Int, Number.isInteger(ilacId) && ilacId > 0 ? ilacId : 0],
          barkod: [sql.VarChar(14), barkod],
        },
      )
      if (!found[0]) {
        res.status(404).json({ mesaj: 'İlaç bulunamadı.' })
        return
      }
      const ilac = found[0]
      const fdaOzet = await fda(ilac.EtkenMadde)
      const fdaKaynak = fdaAlan(fdaOzet)
      let satirlar
      let kaynak
      if (yerelProspektusVar(ilac)) {
        satirlar = sec(ilac, soru)
        kaynak = ilac.Kaynak
        if (fdaKaynak?.metin) {
          const tr = await turkceYanit(turkce, ilac, soru, fdaKaynakMetin(fdaKaynak))
          if (tr) satirlar.push(`Etiket özeti: ${tr}`)
        } else satirlar.push('Hazır API şu an yanıt vermedi. Yanıt yerel prospektüs özetinden üretildi.')
      } else if (fdaKaynak) {
        const tr = await turkceYanit(turkce, ilac, soru, fdaKaynakMetin(fdaKaynak))
        if (tr) {
          satirlar = ['Yerel prospektüs kaydı yok. Yanıt OpenFDA etiketinden Türkçe üretildi.', tr]
        } else {
          satirlar = fdaSec(fdaKaynak, soru)
        }
        kaynak = 'OPENFDA'
      } else {
        res.status(404).json({ mesaj: 'Bu ilaç için yanıtlanacak prospektüs veya etiket özeti yok.' })
        return
      }
      satirlar.push('Bu yanıt tıbbi tavsiye değildir. Doz değişikliğini hekiminiz belirler.')
      const cevap = satirlar.join('\n\n')
      await sorgu(
        `INSERT INTO dbo.AsistanMesaj (KullaniciId, IlacId, Soru, Cevap)
         VALUES (@kullanici, @ilac, @soru, @cevap)`,
        {
          kullanici: [sql.Int, kullaniciId],
          ilac: [sql.Int, ilac.IlacId],
          soru: [sql.NVarChar(1000), soru.slice(0, 1000)],
          cevap: [sql.NVarChar(sql.MAX), cevap],
        },
      )
      res.json({ ilac: ilac.Ad, cevap, kaynak })
    } catch (e) {
      if (e.kod === 'VERITABANI_YOK') {
        res.status(503).json({ kod: 'VERITABANI_YOK', mesaj: e.message })
        return
      }
      res.status(500).json({ mesaj: 'Prospektüs yanıtı üretilemedi.' })
    }
  })

  return app
}
