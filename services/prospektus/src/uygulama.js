// Prospektüs HTTP uygulaması. sorgu/openFda enjekte edilir: gerçek -> db.js + FDA, test -> sahte.
import express from 'express'

const AC_TOK = { AC: 'Aç karnına', TOK: 'Tok karnına', FARKETMEZ: 'Aç veya tok fark etmez' }

export function sec(ilac, soru) {
  const s = soru.toLocaleLowerCase('tr-TR')
  const parca = []
  if (/yan etki|zarar|bulant|baş dön|bas don/.test(s)) parca.push(`Yan etki: ${ilac.YanEtkiler || 'Kayıt yok.'}`)
  if (/aç|tok|yemek|mide|greyfurt/.test(s)) parca.push(`Aç veya tok: ${AC_TOK[ilac.AclikTokluk] || ilac.AclikTokluk}`)
  if (/saat|ne zaman|zaman|unut/.test(s)) parca.push(`Ne zaman: ${ilac.KullanimSekli}`)
  if (/neden|niye|hangi|kimler|endik|hastal/.test(s)) parca.push(`Hangi durumda: ${ilac.Endikasyon}`)
  if (!parca.length) {
    parca.push(`Hangi durumda: ${ilac.Endikasyon}`)
    parca.push(`Ne zaman: ${ilac.KullanimSekli}`)
    parca.push(`Aç veya tok: ${AC_TOK[ilac.AclikTokluk] || ilac.AclikTokluk}`)
  }
  parca.push(`Uyarı: ${ilac.Uyarilar || 'Kayıt yok.'}`)
  return parca
}

export async function openFda(etken) {
  const url = `https://api.fda.gov/drug/label.json?search=openfda.generic_name:"${encodeURIComponent(etken)}"&limit=1`
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 8000)
  try {
    const res = await fetch(url, { signal: ctrl.signal })
    if (!res.ok) return null
    const data = await res.json()
    const hit = data.results?.[0]
    if (!hit) return null
    const indications = hit.indications_and_usage?.[0] || ''
    const dosage = hit.dosage_and_administration?.[0] || ''
    return [indications, dosage].filter(Boolean).join('\n').slice(0, 700)
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export function uygulamaOlustur({ sorgu, sql, fda = openFda } = {}) {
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
         JOIN dbo.Prospektus p ON p.IlacId = i.IlacId
         WHERE (@ilacId > 0 AND i.IlacId = @ilacId) OR (@barkod <> '' AND i.Barkod = @barkod)`,
        {
          ilacId: [sql.Int, Number.isInteger(ilacId) && ilacId > 0 ? ilacId : 0],
          barkod: [sql.VarChar(14), barkod],
        },
      )
      if (!found[0]) {
        res.status(404).json({ mesaj: 'Prospektüs bulunamadı.' })
        return
      }
      const ilac = found[0]
      const fdaOzet = await fda(ilac.EtkenMadde)
      const satirlar = sec(ilac, soru)
      if (fdaOzet) satirlar.push(`OpenFDA kayıt özeti (İngilizce kaynak): ${fdaOzet}`)
      else satirlar.push('Hazır API şu an yanıt vermedi. Yanıt yerel prospektüs özetinden üretildi.')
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
      res.json({ ilac: ilac.Ad, cevap, kaynak: ilac.Kaynak })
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
