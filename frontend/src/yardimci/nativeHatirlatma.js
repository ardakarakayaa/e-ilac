import { apiTaban } from '../api/istemci'
import { nativeKopru } from './mobil'

export function nativeOturumYaz(token, hastalar) {
  const kopru = nativeKopru()
  if (!kopru?.oturumYaz) return
  try {
    kopru.oturumYaz(String(token || ''), String(apiTaban() || ''), JSON.stringify(hastalar || []))
  } catch { /* eski kabuk */ }
}

export function nativeOturumSil() {
  try { nativeKopru()?.oturumSil?.() } catch { /* eski kabuk */ }
}

export function nativeDozlariYaz(dozlar) {
  const kopru = nativeKopru()
  if (!kopru?.dozlariYaz) return false
  try {
    kopru.dozlariYaz(JSON.stringify((dozlar || []).map((d) => ({
      dozId: String(d.dozId),
      zaman: d.planlananZaman || d.zaman || '',
      ilacAd: d.ilacAd || 'İlaç',
      kisi: d.kisi || '',
      durum: d.durum || 'BEKLIYOR',
    }))))
    return true
  } catch {
    return false
  }
}

export function nativeWidgetYaz(ozet) {
  try { nativeKopru()?.widgetYaz?.(JSON.stringify(ozet || {})) } catch { /* eski kabuk */ }
}
