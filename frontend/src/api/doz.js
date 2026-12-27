// İlaç dozları (DozServisi, gRPC; gateway REST köprüsü /api/doz/**)
//   GET  /api/doz/hasta/{hastaId}/bugun   -> orijinalZaman, planlananZaman, kaydirmaDakika
//   GET  /api/doz/hasta/{hastaId}/gecmis?gun=30
//   POST /api/doz/{dozId}/alindi          -> { durum, kaydirilan, mesaj }
//   POST /api/doz/{dozId}/ertele
import { apiGet, apiPost, hastaYoluGerekli } from './istemci'
import { yukle } from './kaynak'
import { dozlar as ornekDozlar, dozGecmisi as ornekGecmis } from '../veri/ornek'

async function hastaYolu(ek) {
  const id = await hastaYoluGerekli()
  return apiGet(`/api/doz/hasta/${encodeURIComponent(id)}/${ek}`)
}

export const bugunkuDozlar = () =>
  yukle(async () => ({ liste: await hastaYolu('bugun') }), () => ({ liste: ornekDozlar }))

export const hastaBugunkuDozlar = (hastaId) => apiGet(`/api/doz/hasta/${encodeURIComponent(hastaId)}/bugun`)

export const dozGecmisi = (gun = 14) =>
  yukle(async () => ({ liste: await hastaYolu(`gecmis?gun=${gun}`) }), () => ({ liste: ornekGecmis }))

export const dozAlindi = (dozId) => apiPost(`/api/doz/${dozId}/alindi`, {})
export const dozErtele = (dozId, dakika = 15) => apiPost(`/api/doz/${dozId}/ertele`, { dakika })
