import { ref } from 'vue'

const ANAHTAR = 'eilac_yeni_yil'

export function yeniYilSezonu(tarih = new Date()) {
  const ay = tarih.getMonth() + 1
  const gun = tarih.getDate()
  return (ay === 12 && gun >= 20) || (ay === 1 && gun <= 10)
}

export function yeniYilAcikOku() {
  try {
    const kayit = localStorage.getItem(ANAHTAR)
    if (kayit === '0') return false
    if (kayit === '1') return true
  } catch { /* depolama kapalı */ }
  return yeniYilSezonu()
}

export const yeniYilAcik = ref(yeniYilAcikOku())

export function yeniYilUygula(acik = yeniYilAcikOku()) {
  yeniYilAcik.value = !!acik
  document.documentElement.classList.toggle('yeni-yil', yeniYilAcik.value)
  try { localStorage.setItem(ANAHTAR, yeniYilAcik.value ? '1' : '0') } catch { /* görünüm yine değişir */ }
  return yeniYilAcik.value
}

export function yeniYilDegistir() {
  return yeniYilUygula(!yeniYilAcik.value)
}
