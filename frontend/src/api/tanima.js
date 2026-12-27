// İlaç tanıma: barkod, karekod, fotoğraf, arama, prospektüs özeti
import { apiGet, apiPost, apiPut } from './istemci'

export const barkodOku = (barkod) => apiGet(`/api/ilac-tanima/barkod/${encodeURIComponent(barkod)}`)
export const kodOku = (kod) => apiPost('/api/ilac-tanima/oku', { kod })
export const gorselTani = (gorsel) => apiPost('/api/ilac-tanima/gorsel', { gorsel })
export const ilacAra = (ad) => apiGet(`/api/ilac-tanima/ara?ad=${encodeURIComponent(ad)}`)
export const ilacOzeti = (ilacId) => apiGet(`/api/ilac-tanima/ilac/${encodeURIComponent(ilacId)}/ozet`)
export const belgeYukle = (ilacId, govde) =>
  apiPut(`/api/ilac-tanima/yonetim/ilac/${encodeURIComponent(ilacId)}/belge`, govde)
