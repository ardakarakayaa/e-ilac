import { nextTick, ref } from 'vue'

const ANAHTAR = 'eilac_tema'

export function temaOku() {
  try {
    return localStorage.getItem(ANAHTAR) === 'koyu' ? 'koyu' : 'acik'
  } catch {
    return 'acik'
  }
}

// Üst çubuk ve profil aynı durumu gösterir.
export const tema = ref(temaOku())

export function temaUygula(yeni = temaOku()) {
  const koyu = yeni === 'koyu'
  tema.value = koyu ? 'koyu' : 'acik'
  document.documentElement.classList.toggle('koyu', koyu)
  document.documentElement.style.colorScheme = koyu ? 'dark' : 'light'
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', koyu ? '#771a2f' : '#c41e3a')
  try {
    localStorage.setItem(ANAHTAR, koyu ? 'koyu' : 'acik')
  } catch {
    /* depolama kapalıysa yalnızca görünüm değişir */
  }
  return koyu ? 'koyu' : 'acik'
}

// Eski görünüm yenisinin içinde yavaşça erir (süre style.css'te). Desteklemeyen cihazda renkler geçişle değişir.
export function temaDegistir() {
  const yeni = tema.value === 'koyu' ? 'acik' : 'koyu'
  const kok = document.documentElement
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return temaUygula(yeni)
  if (!document.startViewTransition) {
    kok.classList.add('tema-gecis-yedek')
    setTimeout(() => kok.classList.remove('tema-gecis-yedek'), 600)
    return temaUygula(yeni)
  }
  kok.classList.add('tema-gecis')
  const g = document.startViewTransition(() => { temaUygula(yeni); return nextTick() })
  g.ready.catch(() => { /* arka arkaya basılırsa ilk geçiş atlanır */ })
  g.finished.finally(() => { if (sonGecis === g) kok.classList.remove('tema-gecis') })
  sonGecis = g
  return yeni
}
let sonGecis = null
