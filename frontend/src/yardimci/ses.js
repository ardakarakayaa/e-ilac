let aktifCumle = null
let nesil = 0
let nabiz = null
let sonMetin = ''

function yerel() {
  return window.EIlacNative
}

function turkceSes() {
  const sesler = window.speechSynthesis?.getVoices?.() ?? []
  return sesler.find((v) => v.lang?.toLowerCase().startsWith('tr'))
    || sesler.find((v) => /turk/i.test(v.name || ''))
}

function sesleriBekle() {
  return new Promise((resolve) => {
    const synth = window.speechSynthesis
    if (!synth) {
      resolve([])
      return
    }
    const mevcut = synth.getVoices()
    if (mevcut.length) {
      resolve(mevcut)
      return
    }
    const bitir = () => {
      synth.removeEventListener('voiceschanged', bitir)
      resolve(synth.getVoices())
    }
    synth.addEventListener('voiceschanged', bitir)
    setTimeout(bitir, 700)
  })
}

function nabizDurdur() {
  clearInterval(nabiz)
  nabiz = null
}

export function sesKes() {
  nesil += 1
  nabizDurdur()
  aktifCumle = null
  try { yerel()?.sesDurdur?.() } catch { /* native yok */ }
  window.speechSynthesis?.cancel()
}

export function sesDuraklat() {
  try {
    if (yerel()?.sesDuraklat) {
      yerel().sesDuraklat()
      return
    }
  } catch { /* web sese düş */ }
  window.speechSynthesis?.pause()
}

export function sesDevam() {
  try {
    if (yerel()?.sesDevam) {
      yerel().sesDevam()
      return
    }
  } catch { /* web sese düş */ }
  window.speechSynthesis?.resume()
}

export async function sesliOku(metin, { onstart, onend, onerror } = {}) {
  if (!metin) return false
  sesKes()
  sonMetin = String(metin)
  const n = nesil
  const kopru = yerel()
  if (kopru?.sesliOku) {
    try {
      onstart?.()
      kopru.sesliOku(String(metin))
      const izle = setInterval(() => {
        if (n !== nesil) {
          clearInterval(izle)
          return
        }
        if (kopru.sesDuraklatildi?.()) return
        if (!kopru.sesCalisiyor?.()) {
          clearInterval(izle)
          onend?.()
        }
      }, 400)
      return true
    } catch {
      /* Web Speech'e düş */
    }
  }
  if (!window.speechSynthesis) {
    onerror?.('Bu cihazda sesli okuma yok.')
    return false
  }
  await sesleriBekle()
  if (n !== nesil) return false
  window.speechSynthesis.cancel()
  window.speechSynthesis.resume()
  const u = new SpeechSynthesisUtterance(sonMetin)
  u.lang = 'tr-TR'
  u.rate = 0.92
  const ses = turkceSes()
  if (ses) u.voice = ses
  aktifCumle = u
  u.onstart = () => { if (n === nesil) onstart?.() }
  u.onend = () => {
    if (n !== nesil) return
    nabizDurdur()
    aktifCumle = null
    onend?.()
  }
  u.onerror = () => {
    if (n !== nesil) return
    nabizDurdur()
    aktifCumle = null
    onerror?.('Sesli okuma başlatılamadı.')
  }
  nabiz = setInterval(() => {
    if (n !== nesil) {
      nabizDurdur()
      return
    }
    if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
      window.speechSynthesis.pause()
      window.speechSynthesis.resume()
    }
  }, 8000)
  window.speechSynthesis.speak(u)
  return true
}
