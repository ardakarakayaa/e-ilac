import { ref } from 'vue'

export const anlikBildirim = ref(null)
let zamanlayici = null
const SURE_MS = 2400
const SURE_KISA_MS = 1600

export function bildir(mesaj, tur = 'bilgi', secenek = {}) {
  if (!mesaj) return
  const sureMs = typeof secenek === 'number' ? secenek : (secenek.sureMs ?? (secenek.kisa ? SURE_KISA_MS : SURE_MS))
  anlikBildirim.value = {
    mesaj,
    tur,
    eylem: typeof secenek === 'object' ? secenek.eylem : undefined,
    eylemYazi: typeof secenek === 'object' ? secenek.eylemYazi : undefined,
  }
  clearTimeout(zamanlayici)
  zamanlayici = setTimeout(() => {
    anlikBildirim.value = null
  }, sureMs)
}

export function anlikKapat() {
  clearTimeout(zamanlayici)
  anlikBildirim.value = null
}
