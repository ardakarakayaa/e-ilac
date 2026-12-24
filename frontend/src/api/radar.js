// İlaçRadar stok ve muadil
import { apiGet, apiPost, seciliHastaId } from './istemci'

export const stokSorgula = (barkod, il, ilce) => {
  const q = new URLSearchParams({ barkod, il })
  if (ilce) q.set('ilce', ilce)
  return apiGet(`/api/ilacradar/stok?${q}`)
}

export const muadilOner = (barkod, il) =>
  apiGet(`/api/ilacradar/muadil?barkod=${encodeURIComponent(barkod)}&il=${encodeURIComponent(il)}`)

export const ilacAyirt = (barkod, eczaneKodu) => {
  const hastaId = seciliHastaId()
  return apiPost('/api/ilacradar/ayirt', { barkod, eczaneKodu, ...(hastaId ? { hastaId: Number(hastaId) } : {}) })
}
