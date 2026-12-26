// OpenFDA İngilizce etiket metnini sohbet yanıtı için sade Türkçeye çevirir.
// Anahtar yoksa null döner; servis yerel Türkçe kayda veya İngilizce yedeğe düşer.
const SISTEM = `Sen bir ilaç bilgilendirme asistanısın. Görevin, verilen ilaç etiket metnini kullanarak kullanıcının sorusunu yaşlı bir kişinin anlayacağı sade Türkçeyle yanıtlamak.
Kurallar:
- YALNIZCA <kaynak_metin> içindeki bilgileri kullan. Metinde olmayan doz, uyarı veya yorum ekleme.
- Yanıtın tamamı Türkçe olsun. İngilizce cümle bırakma. İlaç adı ve etken madde olduğu gibi kalabilir.
- Doz önerme, doz değiştirme veya ilacı bırakma tavsiyesi verme.
- Kısa cümleler kur. Tıbbi terimleri parantez içinde açıkla.
- Yanıtın SADECE şu JSON olsun: {"cevap": string}`

const GEMINI_VARSAYILAN_MODEL = 'gemini-3.5-flash-lite'
const ANTHROPIC_VARSAYILAN_MODEL = 'claude-haiku-5-5'

function jsonCikar(metin) {
  if (typeof metin !== 'string') return null
  const bas = metin.indexOf('{')
  const son = metin.lastIndexOf('}')
  if (bas < 0 || son <= bas) return null
  try {
    return JSON.parse(metin.slice(bas, son + 1))
  } catch {
    return null
  }
}

function saglayiciSec(env) {
  if (env.GEMINI_API_KEY) return 'gemini'
  if (env.ANTHROPIC_API_KEY) return 'anthropic'
  return null
}

function modelSec(env, saglayici) {
  const istenen = typeof env.ILAC_TANIMA_AI_MODEL === 'string' ? env.ILAC_TANIMA_AI_MODEL.trim() : ''
  if (saglayici === 'gemini') {
    if (istenen && !/^claude-/i.test(istenen)) return istenen
    return GEMINI_VARSAYILAN_MODEL
  }
  if (istenen && !/^gemini-/i.test(istenen)) return istenen
  return ANTHROPIC_VARSAYILAN_MODEL
}

async function istekAt(fetchFn, url, secenek, zamanAsimi) {
  const iptal = new AbortController()
  const sayac = setTimeout(() => iptal.abort(), zamanAsimi)
  try {
    return await fetchFn(url, { ...secenek, signal: iptal.signal })
  } finally {
    clearTimeout(sayac)
  }
}

function geminiMetin(veri) {
  const parcalar = veri?.candidates?.[0]?.content?.parts
  if (!Array.isArray(parcalar)) return ''
  return parcalar.map((p) => (typeof p?.text === 'string' ? p.text : '')).join('')
}

export function turkceCevapOlustur({ env = process.env, fetchFn = globalThis.fetch } = {}) {
  const saglayici = saglayiciSec(env)
  if (!saglayici) return null
  const model = modelSec(env, saglayici)
  const zamanAsimi = Number(env.PROSPEKTUS_AI_ZAMAN_ASIMI_MS || env.ILAC_TANIMA_AI_ZAMAN_ASIMI_MS || 20000)

  async function modelCagir(kullanici) {
    if (saglayici === 'gemini') {
      const taban = (env.ILAC_TANIMA_AI_URL || 'https://generativelanguage.googleapis.com').replace(/\/$/, '')
      const res = await istekAt(
        fetchFn,
        `${taban}/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: SISTEM }] },
            contents: [{ role: 'user', parts: [{ text: kullanici }] }],
            generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 800 },
          }),
        },
        zamanAsimi,
      )
      if (!res.ok) throw new Error(`AI HTTP ${res.status}`)
      return geminiMetin(await res.json())
    }
    const taban = (env.ILAC_TANIMA_AI_URL || 'https://api.anthropic.com').replace(/\/$/, '')
    const res = await istekAt(
      fetchFn,
      `${taban}/v1/messages`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({
          model,
          max_tokens: 800,
          system: SISTEM,
          messages: [{ role: 'user', content: kullanici }],
        }),
      },
      zamanAsimi,
    )
    if (!res.ok) throw new Error(`AI HTTP ${res.status}`)
    const veri = await res.json()
    return (veri.content ?? []).filter((c) => c.type === 'text').map((c) => c.text).join('')
  }

  async function turkce({ ilacAd, soru, kaynakMetin }) {
    const kullanici = `İlaç: ${ilacAd}\nSoru: ${soru}\n<kaynak_metin>\n${String(kaynakMetin || '').slice(0, 4000)}\n</kaynak_metin>`
    const ham = await modelCagir(kullanici)
    const j = jsonCikar(ham)
    const cevap = typeof j?.cevap === 'string' ? j.cevap.trim() : ''
    return cevap ? cevap.slice(0, 1800) : null
  }

  turkce.model = model
  return turkce
}
