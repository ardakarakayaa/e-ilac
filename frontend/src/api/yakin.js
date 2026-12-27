// Yakın servisi: ilaç içti mi, yakın listesi, yönetim
import { apiDelete, apiGet, apiPatch, apiPost, apiPut, hastaYoluGerekli } from './istemci'

export const yakinHastalarim = () => apiGet('/api/yakin/hastalarim')

export async function yakinDurum(gun = 7) {
  const id = await hastaYoluGerekli()
  return apiGet(`/api/yakin/hasta/${encodeURIComponent(id)}/durum?gun=${gun}`)
}

export async function yakinlar(hastaId) {
  const id = hastaId ?? await hastaYoluGerekli()
  return apiGet(`/api/yakin/hasta/${encodeURIComponent(id)}/yakinlar`)
}

export async function yakinEkle(govde) {
  const id = await hastaYoluGerekli()
  return apiPost(`/api/yakin/hasta/${encodeURIComponent(id)}/yakinlar`, govde)
}

export async function yakinGuncelle(yakinKullaniciId, govde, hastaId) {
  const id = hastaId ?? await hastaYoluGerekli()
  return apiPatch(`/api/yakin/hasta/${encodeURIComponent(id)}/yakinlar/${encodeURIComponent(yakinKullaniciId)}`, govde)
}

export async function yakinKaldir(yakinKullaniciId) {
  const id = await hastaYoluGerekli()
  return apiDelete(`/api/yakin/hasta/${encodeURIComponent(id)}/yakinlar/${encodeURIComponent(yakinKullaniciId)}`)
}

export async function onayModuKaydet(onayModu) {
  const id = await hastaYoluGerekli()
  return apiPut(`/api/yakin/hasta/${encodeURIComponent(id)}/onay-modu`, { onayModu })
}

export async function hastaIlaclari(hastaId) {
  const id = hastaId ?? await hastaYoluGerekli()
  return apiGet(`/api/yakin/hasta/${encodeURIComponent(id)}/ilaclar`)
}

export async function ilacEkle(govde, hastaId) {
  const id = hastaId ?? await hastaYoluGerekli()
  return apiPost(`/api/yakin/hasta/${encodeURIComponent(id)}/ilaclar`, govde)
}

export async function ilacKaldir(receteKalemId, hastaId) {
  const id = hastaId ?? await hastaYoluGerekli()
  return apiDelete(`/api/yakin/hasta/${encodeURIComponent(id)}/ilaclar/${encodeURIComponent(receteKalemId)}`)
}
