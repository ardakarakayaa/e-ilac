// Takip servisi: raporlu ilaç, vital ölçüm, bildirim, doktor paneli
import { apiGet, apiPost, apiPut, hastaYoluGerekli } from './istemci'

export async function raporluIlaclar() {
  const id = await hastaYoluGerekli()
  return apiGet(`/api/takip/hasta/${encodeURIComponent(id)}/raporlu-ilaclar`)
}

export async function vitaller(gun = 30, tur) {
  const id = await hastaYoluGerekli()
  const q = new URLSearchParams({ gun: String(gun) })
  if (tur) q.set('tur', tur)
  return apiGet(`/api/takip/hasta/${encodeURIComponent(id)}/vitaller?${q}`)
}

export async function vitalKaydet(govde) {
  const id = await hastaYoluGerekli()
  return apiPost(`/api/takip/hasta/${encodeURIComponent(id)}/vitaller`, govde)
}

export const bildirimler = (yalnizOkunmamis = false) =>
  apiGet(`/api/takip/bildirimler?yalnizOkunmamis=${yalnizOkunmamis ? 'true' : 'false'}&limit=50`)

export const bildirimOkundu = (bildirimId) => apiPost(`/api/takip/bildirimler/${encodeURIComponent(bildirimId)}/okundu`)
export const bildirimleriOkundu = () => apiPost('/api/takip/bildirimler/okundu')
export const doktorHastalari = () => apiGet('/api/takip/doktor/hastalar')
export const kontrolGuncelle = (receteId, kontrolTarihi) =>
  apiPut(`/api/takip/recete/${encodeURIComponent(receteId)}/kontrol`, { kontrolTarihi })
export const raporUzat = (receteId, yeniBitis, kontrolTarihi) =>
  apiPost(`/api/takip/recete/${encodeURIComponent(receteId)}/rapor-uzat`, {
    yeniBitis,
    ...(kontrolTarihi ? { kontrolTarihi } : {}),
  })
