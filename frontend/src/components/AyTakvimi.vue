<script setup>
// Aylık takvim: kaydı olan günlerde durum renginde nokta gösterir,
// dokunulan günü v-model ile dışarı verir ('YYYY-MM-DD').
import { ref, computed } from 'vue'
import Ikon from './Ikon.vue'

const props = defineProps({
  kayitlar: { type: Array, default: () => [] }, // [{ tarih: 'YYYY-MM-DD...', durum }]
})
const secili = defineModel({ type: String })

const gunAnahtari = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const bugun = gunAnahtari(new Date())

const baslangic = secili.value ? new Date(secili.value) : new Date()
const ay = ref(new Date(baslangic.getFullYear(), baslangic.getMonth(), 1))

const ayBasligi = computed(() =>
  ay.value.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' }))
const gunAdlari = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz']

const noktaRengi = {
  PLANLANDI: 'bg-bilgi', YAKLASIYOR: 'bg-uyari', GECTI: 'bg-soluk', UYGULANDI: 'bg-basari', YAPILDI: 'bg-basari', TAMAMLANDI: 'bg-basari', GECIKTI: 'bg-hata',
  ATLANDI: 'bg-soluk', IPTAL: 'bg-hata',
}

// Gün -> o günün durumları
const gunlereGore = computed(() => {
  const m = {}
  for (const k of props.kayitlar) (m[k.tarih.slice(0, 10)] ??= []).push(k.durum)
  return m
})

// Pazartesiden başlayan 6x7'lik ızgara (önceki/sonraki ayın günleri soluk)
const hucreler = computed(() => {
  const ilk = ay.value
  const kaydirma = (ilk.getDay() + 6) % 7
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(ilk.getFullYear(), ilk.getMonth(), 1 - kaydirma + i)
    const anahtar = gunAnahtari(d)
    return { anahtar, gun: d.getDate(), buAy: d.getMonth() === ilk.getMonth(),
      durumlar: gunlereGore.value[anahtar] ?? [] }
  })
})

const ayDegistir = (fark) => {
  ay.value = new Date(ay.value.getFullYear(), ay.value.getMonth() + fark, 1)
}
const gunSec = (h) => {
  secili.value = h.anahtar
  if (!h.buAy) ay.value = new Date(h.anahtar.slice(0, 7) + '-01T00:00')
}
</script>

<template>
  <div>
    <div class="mb-3 flex items-center justify-between">
      <button type="button" class="rounded-lg p-2 text-ana active:bg-ana-acik" aria-label="Önceki ay" @click="ayDegistir(-1)">
        <Ikon ad="geri" :boyut="20" />
      </button>
      <p class="font-semibold capitalize">{{ ayBasligi }}</p>
      <button type="button" class="rotate-180 rounded-lg p-2 text-ana active:bg-ana-acik" aria-label="Sonraki ay" @click="ayDegistir(1)">
        <Ikon ad="geri" :boyut="20" />
      </button>
    </div>

    <div class="grid grid-cols-7 text-center text-xs text-soluk">
      <span v-for="g in gunAdlari" :key="g" class="py-1">{{ g }}</span>
    </div>

    <div class="grid grid-cols-7 gap-y-1 text-center">
      <button v-for="h in hucreler" :key="h.anahtar" type="button" @click="gunSec(h)"
        class="mx-auto flex h-11 w-11 flex-col items-center justify-center rounded-xl text-sm transition"
        :class="[
          h.anahtar === secili ? 'bg-ana text-white font-semibold'
            : h.anahtar === bugun ? 'bg-ana-acik text-ana-koyu font-semibold'
            : h.buAy ? 'text-metin active:bg-gray-100' : 'text-gray-300',
        ]">
        {{ h.gun }}
        <span class="mt-0.5 flex h-1.5 gap-0.5">
          <span v-for="(d, i) in h.durumlar.slice(0, 3)" :key="i"
            class="h-1.5 w-1.5 rounded-full"
            :class="h.anahtar === secili ? 'bg-white' : (noktaRengi[d] ?? 'bg-ana')" />
        </span>
      </button>
    </div>
  </div>
</template>
