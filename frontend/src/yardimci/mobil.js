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

// Android kabuğu köprüyü sayfa yüklendikten sonra bağlayabilir.
export async function kopruyuBekle() {
  if (nativeKopru()) return nativeKopru()
  let nativeBeklenir = false
  try { nativeBeklenir = Boolean(window.Capacitor?.isNativePlatform?.()) } catch { /* Capacitor yok */ }
  if (!nativeBeklenir && !/;\s*wv\)/i.test(navigator.userAgent || '')) return null
  for (let i = 0; i < 12; i++) {
    await new Promise((r) => setTimeout(r, 150))
    if (nativeKopru()) return nativeKopru()
  }
  return nativeKopru()
}
