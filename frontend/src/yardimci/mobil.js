// Mobil / yerel uygulama algılama. Android kabuğu window.EIlacNative köprüsünü enjekte eder.
export function nativeKopru() {
  try {
    return window.EIlacNative || null
  } catch {
    return null
  }
}

export function nativeUygulamaMi() {
  return Boolean(nativeKopru())
}

export function mobilCihazMi() {
  if (nativeUygulamaMi()) return true
  try {
    if (window.Capacitor?.isNativePlatform?.()) return true
  } catch { /* Capacitor yok */ }
  const ua = navigator.userAgent || ''
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return true
  return navigator.maxTouchPoints > 1 && window.matchMedia?.('(pointer: coarse)')?.matches
}
