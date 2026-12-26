const ANAHTAR = 'eilac_tema'

export function temaOku() {
  try {
    return localStorage.getItem(ANAHTAR) === 'koyu' ? 'koyu' : 'acik'
  } catch {
    return 'acik'
  }
}

export function temaUygula(tema = temaOku()) {
  const koyu = tema === 'koyu'
  document.documentElement.classList.toggle('koyu', koyu)
  document.documentElement.style.colorScheme = koyu ? 'dark' : 'light'
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', koyu ? '#111827' : '#c41e3a')
  try {
    localStorage.setItem(ANAHTAR, koyu ? 'koyu' : 'acik')
  } catch {
    /* depolama kapalıysa yalnızca görünüm değişir */
  }
  return koyu ? 'koyu' : 'acik'
}

export function temaDegistir() {
  return temaUygula(temaOku() === 'koyu' ? 'acik' : 'koyu')
}
