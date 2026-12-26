import { ref } from 'vue'

export const anlikBildirim = ref(null)
let zamanlayici = null
const SURE_MS = 3500

export function bildir(mesaj, tur = 'bilgi') {
  if (!mesaj) return
  anlikBildirim.value = { mesaj, tur }
  clearTimeout(zamanlayici)
  zamanlayici = setTimeout(() => {
    anlikBildirim.value = null
  }, SURE_MS)
}

export function anlikKapat() {
  clearTimeout(zamanlayici)
  anlikBildirim.value = null
}
