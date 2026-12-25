// İlaçRadar: stok, muadil, ayırtma (hasta tarafı), eczacı işlemleri ve talep haritası.
// Yollar docs/ILACRADAR.md ve docs/kontratlar/gateway-openapi.yaml ile birebir aynıdır.
import { apiGet, apiPost, seciliHastaId } from './istemci'

export const stokSorgula = (barkod, il, ilce) => {
  const q = new URLSearchParams({ barkod, il })
  if (ilce) q.set('ilce', ilce)
  return apiGet(`/api/ilacradar/stok?${q}`)
}

export const muadilOner = (barkod, il) =>
  apiGet(`/api/ilacradar/muadil?barkod=${encodeURIComponent(barkod)}&il=${encodeURIComponent(il)}`)

// Seçili hasta varsa (yakın senaryosu) hastaId gönderilir; yoksa servis kullanıcının kendi hastasını bulur.
const hastaIdParcasi = () => {
  const id = seciliHastaId()
  return id ? { hastaId: Number(id) } : {}
}

export const ilacAyirt = (barkod, eczaneKodu) => apiPost('/api/ilacradar/ayirt', { barkod, eczaneKodu, ...hastaIdParcasi() })

// ---------- Hasta tarafı ----------
const kodYolu = (kod) => `/api/ilacradar/ayirt/${encodeURIComponent(kod)}`

// GET /api/ilacradar/ayirtmalarim: son 30 günün ayırtmaları, en yeni üstte
export const hastaAyirtmalari = () => {
  const q = new URLSearchParams(hastaIdParcasi())
  return apiGet(`/api/ilacradar/ayirtmalarim${q.size ? `?${q}` : ''}`)
}

export const ayirtmaDurum = (kod) => {
  const q = new URLSearchParams(hastaIdParcasi())
  return apiGet(`${kodYolu(kod)}${q.size ? `?${q}` : ''}`)
}

// POST .../iptal: servis JSON nesne gövdesi bekler
export const ayirtmaIptal = (kod) => apiPost(`${kodYolu(kod)}/iptal`, hastaIdParcasi())

// ---------- Eczacı tarafı (ECZACI rolü) ----------
export const eczaneAyirtmalari = () => apiGet('/api/ilacradar/eczane/ayirtmalar')
export const onayla = (kod) => apiPost(`${kodYolu(kod)}/onayla`)
export const reddet = (kod) => apiPost(`${kodYolu(kod)}/reddet`)
export const teslim = (kod) => apiPost(`${kodYolu(kod)}/teslim`)

// ---------- Talep haritası ----------
export const talepHaritasi = (il, ilce) => {
  const q = new URLSearchParams()
  if (il) q.set('il', il)
  if (ilce) q.set('ilce', ilce)
  return apiGet(`/api/ilacradar/talep-haritasi${q.size ? `?${q}` : ''}`)
}
