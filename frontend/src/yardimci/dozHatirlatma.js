import { ref } from 'vue'

export const bekleyenDoz = ref(null)

export function dozHatirlat(doz) {
  if (!doz?.dozId) return
  bekleyenDoz.value = {
    dozId: String(doz.dozId),
    ilacAd: doz.ilacAd || doz.ilac || 'İlaç',
    kisi: doz.kisi || '',
    zaman: doz.planlananZaman || doz.zaman || '',
  }
}

export function dozHatirlatKapat() {
  bekleyenDoz.value = null
}
