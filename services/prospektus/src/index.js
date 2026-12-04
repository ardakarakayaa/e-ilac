import express from 'express'
import { pool } from './db.js'

const app = express()
app.use(express.json())

function sec(ilac, soru) {
  const s = soru.toLocaleLowerCase('tr-TR')
  const parca = []
  if (/yan etki|zarar|bulant|baş dön|bas don/.test(s)) parca.push(`Yan etki: ${ilac.yan_etki}`)
  if (/aç|tok|yemek|mide|greyfurt/.test(s)) parca.push(`Aç veya tok: ${ilac.aclik_tokluk}`)
  if (/saat|ne zaman|zaman|unut/.test(s)) {
    parca.push(`Ne zaman: ${ilac.ne_zaman}`)
    parca.push(`Saat: ${ilac.saat_onerisi}`)
  }
  if (/neden|niye|hangi|kimler|endik|hastal/.test(s)) parca.push(`Hangi durumda: ${ilac.endikasyon}`)
  if (!parca.length) {
    parca.push(`Hangi durumda: ${ilac.endikasyon}`)
    parca.push(`Ne zaman: ${ilac.ne_zaman}`)
    parca.push(`Saat: ${ilac.saat_onerisi}`)
    parca.push(`Aç veya tok: ${ilac.aclik_tokluk}`)
  }
  parca.push(`Uyarı: ${ilac.uyarilar}`)
  return parca
}

async function openFda(etken) {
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

app.get('/saglik', (_req, res) => {
  res.json({ durum: 'hazir' })
})

app.post('/sohbet', async (req, res) => {
  const ilacId = Number(req.body.ilac_id)
  const soru = String(req.body.soru || '').trim()
  const kullaniciId = Number(req.body.kullanici_id)
  if (!ilacId || !soru || !kullaniciId) {
    res.status(400).json({ mesaj: 'İlaç, soru ve kullanıcı gerekli.' })
    return
  }
  const found = await pool.query(
    `SELECT i.id, i.ad, i.etken_madde, p.*
     FROM ilac i
     JOIN prospektus p ON p.ilac_id = i.id
     WHERE i.id = $1`,
    [ilacId]
  )
  if (!found.rowCount) {
    res.status(404).json({ mesaj: 'Prospektüs bulunamadı.' })
    return
  }
  const ilac = found.rows[0]
  const fda = await openFda(ilac.etken_madde)
  const satirlar = sec(ilac, soru)
  if (fda) {
    satirlar.push(`OpenFDA kayıt özeti (İngilizce kaynak): ${fda}`)
  } else {
    satirlar.push('Hazır API şu an yanıt vermedi. Yanıt yerel prospektüs özetinden üretildi.')
  }
  satirlar.push('Bu yanıt tıbbi tavsiye değildir. Doz değişikliğini hekiminiz belirler.')
  const cevap = satirlar.join('\n\n')
  await pool.query(
    'INSERT INTO chatbot_mesaj (kullanici_id, ilac_id, soru, cevap) VALUES ($1, $2, $3, $4)',
    [kullaniciId, ilacId, soru, cevap]
  )
  res.json({ ilac: ilac.ad, cevap, kaynak: ilac.kaynak })
})

const port = Number(process.env.PROSPEKTUS_PORT || 4002)
app.listen(port, () => {
  console.log(`Prospektüs servisi ${port}`)
})
