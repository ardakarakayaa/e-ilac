// İlaç tanıma: barkod, arama, prospektüs özeti
import { apiGet } from './istemci'

export const barkodOku = (barkod) => apiGet(`/api/ilac-tanima/barkod/${encodeURIComponent(barkod)}`)
export const ilacAra = (ad) => apiGet(`/api/ilac-tanima/ara?ad=${encodeURIComponent(ad)}`)
export const ilacOzeti = (ilacId) => apiGet(`/api/ilac-tanima/ilac/${encodeURIComponent(ilacId)}/ozet`)
