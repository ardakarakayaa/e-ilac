// AI istemcisi: istek biçimi, JSON çıkarma ve çıktı denetimi (sahte fetch; ağ gerektirmez).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { aiOlustur, gorselDogrula, jsonCikar, ozetDogrula } from '../src/is/ai.js'

test('anahtar yoksa AI kapalı (null)', () => {
  assert.equal(aiOlustur({ env: {} }), null)
})

test('prospektusOzetle: Messages API isteği ve doğrulanmış JSON', async () => {
  const istekler = []
  const fetchFn = async (url, secenek) => {
    istekler.push({ url, secenek, govde: JSON.parse(secenek.body) })
    return {
      ok: true,
      json: async () => ({
        content: [{ type: 'text', text: 'İşte özet:\n{"neIcinKullanilir":"Ağrı ve ateş için.","nasilKullanilir":"Günde en fazla 4 kez.","acTok":"FARKETMEZ","onemliUyarilar":["a","b","c","d","e","f"],"sikYanEtkiler":[],"kimlerKullanmamali":[1,"Karaciğer hastaları"],"hemenDoktoraBasvurun":[],"etkilesimler":[],"saklama":null}' }],
      }),
    }
  }
  const ai = aiOlustur({ env: { ANTHROPIC_API_KEY: 'k', ILAC_TANIMA_AI_MODEL: 'm1' }, fetchFn })
  const ozet = await ai.prospektusOzetle({ ilacAd: 'Parol 500 mg', etkenMadde: 'Parasetamol', kaynakMetin: 'Endikasyon: Ağrı ve ateş.' })
  assert.equal(istekler[0].url, 'https://api.anthropic.com/v1/messages')
  assert.equal(istekler[0].secenek.headers['x-api-key'], 'k')
  assert.equal(istekler[0].secenek.headers['anthropic-version'], '2023-06-01')
  assert.equal(istekler[0].govde.model, 'm1')
  assert.match(istekler[0].govde.system, /YALNIZCA <resmi_metin>/)
  assert.match(istekler[0].govde.messages[0].content[0].text, /<resmi_metin>\nEndikasyon: Ağrı ve ateş\.\n<\/resmi_metin>/)
  assert.equal(ozet.onemliUyarilar.length, 5)
  assert.deepEqual(ozet.kimlerKullanmamali, ['Karaciğer hastaları'])
})

test('HTTP hatası ve zaman aşımı AI_HATASI olur', async () => {
  const hatali = aiOlustur({ env: { ANTHROPIC_API_KEY: 'k' }, fetchFn: async () => ({ ok: false, status: 529 }) })
  await assert.rejects(hatali.prospektusOzetle({ ilacAd: 'x', kaynakMetin: 'y' }), { kod: 'AI_HATASI' })
  const yavas = aiOlustur({
    env: { ANTHROPIC_API_KEY: 'k', ILAC_TANIMA_AI_ZAMAN_ASIMI_MS: '20' },
    fetchFn: (_u, { signal }) => new Promise((_c, red) => signal.addEventListener('abort', () => red(Object.assign(new Error('iptal'), { name: 'AbortError' })))),
  })
  await assert.rejects(yavas.gorselOku({ base64: 'AA', mimeType: 'image/jpeg' }), { kod: 'AI_HATASI', message: /zamanında/ })
})

test('jsonCikar ve doğrulayıcılar', () => {
  assert.equal(jsonCikar('json yok'), null)
  assert.deepEqual(jsonCikar('```json\n{"a":1}\n```'), { a: 1 })
  assert.equal(ozetDogrula({ acTok: 'TOK' }), null)
  assert.equal(ozetDogrula({ neIcinKullanilir: 'x', acTok: 'YANLIS' }).acTok, 'BELIRTILMEMIS')
  const g = gorselDogrula({ barkod: '8699 5140 10103', gtin: 'abc', ilacAdi: '  Parol  ', guven: 3 })
  assert.equal(g.barkod, '8699514010103')
  assert.equal(g.gtin, null)
  assert.equal(g.ilacAdi, 'Parol')
  assert.equal(g.guven, null)
  assert.equal(g.ilacMi, true)
})
