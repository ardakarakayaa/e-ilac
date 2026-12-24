// Yakın servisi: ilaç içti mi, yakın listesi
import { apiGet, hastaYoluGerekli } from './istemci'

export const yakinHastalarim = () => apiGet('/api/yakin/hastalarim')

export async function yakinDurum(gun = 7) {
  const id = await hastaYoluGerekli()
  return apiGet(`/api/yakin/hasta/${encodeURIComponent(id)}/durum?gun=${gun}`)
}

export async function yakinlar() {
  const id = await hastaYoluGerekli()
  return apiGet(`/api/yakin/hasta/${encodeURIComponent(id)}/yakinlar`)
}
