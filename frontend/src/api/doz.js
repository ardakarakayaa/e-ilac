// İlaç dozları (DozServisi, gRPC; gateway REST köprüsü /api/doz/**)
//   GET  /api/doz/hasta/{hastaId}/bugun
//   GET  /api/doz/hasta/{hastaId}/gecmis?gun=30
//   POST /api/doz/{dozId}/alindi
import { apiGet, apiPost, hastaIdBul } from './istemci'
import { yukle } from './kaynak'
import { dozlar as ornekDozlar, dozGecmisi as ornekGecmis } from '../veri/ornek'

async function hastaYolu(ek) {
  const id = await hastaIdBul()
  if (!id) throw Object.assign(new Error('Hasta yok'), { mesaj: 'Takip edilen hasta yok' })
  return apiGet(`/api/doz/hasta/${encodeURIComponent(id)}/${ek}`)
}

export const bugunkuDozlar = () =>
  yukle(async () => ({ liste: await hastaYolu('bugun') }), () => ({ liste: ornekDozlar }))

export const dozGecmisi = (gun = 14) =>
  yukle(async () => ({ liste: await hastaYolu(`gecmis?gun=${gun}`) }), () => ({ liste: ornekGecmis }))

export const dozAlindi = (dozId) => apiPost(`/api/doz/${dozId}/alindi`, {})
