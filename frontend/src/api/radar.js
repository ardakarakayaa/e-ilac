// İlaçRadar stok, muadil, ayırtma, eczacı ve talep haritası
import { apiGet, apiPost, seciliHastaId } from './istemci'

function konumEkle(q, konum) {
  if (konum?.enlem != null && konum?.boylam != null) {
    q.set('enlem', String(konum.enlem))
    q.set('boylam', String(konum.boylam))
  }
}

export const stokSorgula = (barkod, il, ilce, konum) => {
  const q = new URLSearchParams({ barkod, il })
  if (ilce) q.set('ilce', ilce)
  konumEkle(q, konum)
  return apiGet(`/api/ilacradar/stok?${q}`)
}

export const muadilOner = (barkod, il, konum) => {
  const q = new URLSearchParams({ barkod, il })
  konumEkle(q, konum)
  return apiGet(`/api/ilacradar/muadil?${q}`)
}

export const ilacAyirt = (barkod, eczaneKodu, receteKalemId) => {
  const hastaId = seciliHastaId()
  return apiPost('/api/ilacradar/ayirt', {
    barkod,
    eczaneKodu,
    ...(hastaId ? { hastaId: Number(hastaId) } : {}),
    ...(receteKalemId ? { receteKalemId: Number(receteKalemId) } : {}),
  })
}

export const hastaAyirtmalari = () => {
  const hastaId = seciliHastaId()
  return apiGet(`/api/ilacradar/ayirtmalar${hastaId ? `?hastaId=${encodeURIComponent(hastaId)}` : ''}`)
}

export const ayirtmaIptal = (kod) => {
  const hastaId = seciliHastaId()
  return apiPost(`/api/ilacradar/ayirt/${encodeURIComponent(kod)}/iptal`, hastaId ? { hastaId: Number(hastaId) } : {})
}

export const eczaneAyirtmalari = () => apiGet('/api/ilacradar/eczane/ayirtmalar')
export const eczaneStokOku = (barkod, eczaneKodu) => {
  const q = new URLSearchParams({ barkod })
  if (eczaneKodu) q.set('eczaneKodu', eczaneKodu)
  return apiGet(`/api/ilacradar/eczane/stok?${q}`)
}
export const eczaneStokGuncelle = (barkod, adet, eczaneKodu) =>
  apiPost('/api/ilacradar/eczane/stok', { barkod, adet: Number(adet), ...(eczaneKodu ? { eczaneKodu } : {}) })
export const ayirtmaOnayla = (kod) => apiPost(`/api/ilacradar/ayirt/${encodeURIComponent(kod)}/onayla`)
export const ayirtmaReddet = (kod) => apiPost(`/api/ilacradar/ayirt/${encodeURIComponent(kod)}/reddet`)
export const ayirtmaTeslim = (kod) => apiPost(`/api/ilacradar/ayirt/${encodeURIComponent(kod)}/teslim`)

export const talepHaritasi = (il, ilce) => {
  const q = new URLSearchParams()
  if (il) q.set('il', il)
  if (ilce) q.set('ilce', ilce)
  const s = q.toString()
  return apiGet(`/api/ilacradar/talep-haritasi${s ? `?${s}` : ''}`)
}

export const haberVerKaydet = (govde) => apiPost('/api/ilacradar/haber-ver', govde)
export const haberVerListe = () => apiGet('/api/ilacradar/haber-ver')
export const haberVerIptal = (id) => apiPost(`/api/ilacradar/haber-ver/${encodeURIComponent(id)}/iptal`)
