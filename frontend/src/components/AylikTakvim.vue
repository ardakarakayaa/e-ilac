<script setup>
// Aylık görünüm: doktor (mavi) ve aşı (turkuaz) randevulu günler dolu renkle boyanır; ilaç olan günlerde sayının altında nokta vardır.
import { computed, ref } from 'vue'
import Ikon from './Ikon.vue'
import { gunAnahtari } from '../yardimci/dozZamani'
import { TUR } from '../yardimci/randevuTuru'

const props = defineProps({ kayitlar: { type: Array, default: () => [] }, ilacGunleri: { type: Set, default: () => new Set() } }) // [{ tur, tarih, baslik, saat, durum }]
const ilacVar = (gun) => props.ilacGunleri.has(gun)
const secili = defineModel({ type: String, default: '' })
const ay = defineModel('ay', { type: String, required: true }) // 'YYYY-MM'
const bugun = ref(gunAnahtari(new Date()))

const ilk = computed(() => { const [y, a] = ay.value.split('-').map(Number); return new Date(y, a - 1, 1) })
const baslik = computed(() => ilk.value.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' }))
const gunler = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz']
const turler = computed(() => {
  const m = {}
  for (const k of props.kayitlar) (m[k.tarih.slice(0, 10)] ??= new Set()).add(k.tur)
  return m
})
const hucreler = computed(() => {
  const kay = (ilk.value.getDay() + 6) % 7
  const son = new Date(ilk.value.getFullYear(), ilk.value.getMonth() + 1, 0).getDate()
  return Array.from({ length: Math.ceil((kay + son) / 7) * 7 }, (_, i) => {
    const d = new Date(ilk.value.getFullYear(), ilk.value.getMonth(), 1 - kay + i)
    const gun = gunAnahtari(d)
    const t = [...(turler.value[gun] ?? [])].sort().reverse()
    return { gun, no: d.getDate(), buAy: d.getMonth() === ilk.value.getMonth(), t }
  })
})
const zemin = (t) => (t.length > 1 ? `linear-gradient(135deg, ${TUR.doktor.renk} 50%, ${TUR.asi.renk} 50%)` : t.length ? TUR[t[0]].renk : '')
const etiket = (h) => [new Date(`${h.gun}T00:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' }), ...h.t.map((t) => TUR[t].ad), ...(ilacVar(h.gun) ? ['İlaç'] : [])].join(', ')
function ayDegis(n) {
  ay.value = gunAnahtari(new Date(ilk.value.getFullYear(), ilk.value.getMonth() + n, 1)).slice(0, 7)
  secili.value = ''
}
</script>

<template>
  <div>
    <div class="mb-2 flex items-center justify-between">
      <button type="button" class="flex h-11 w-11 items-center justify-center rounded-xl text-ana active:bg-ana-acik" aria-label="Önceki ay" @click="ayDegis(-1)"><Ikon ad="geri" :boyut="20" /></button>
      <p class="font-semibold capitalize" aria-live="polite">{{ baslik }}</p>
      <button type="button" class="flex h-11 w-11 rotate-180 items-center justify-center rounded-xl text-ana active:bg-ana-acik" aria-label="Sonraki ay" @click="ayDegis(1)"><Ikon ad="geri" :boyut="20" /></button>
    </div>
    <div class="grid grid-cols-7 text-center text-xs text-soluk"><span v-for="g in gunler" :key="g" class="py-1">{{ g }}</span></div>
    <div class="grid grid-cols-7 gap-y-1">
      <button v-for="h in hucreler" :key="h.gun" type="button" :aria-label="etiket(h)" :aria-pressed="secili === h.gun" :disabled="!h.buAy"
        class="relative mx-auto flex h-11 w-full max-w-11 items-center justify-center rounded-xl text-sm"
        :class="[h.t.length && h.buAy ? 'font-bold text-white' : h.buAy ? 'active:bg-zemin' : 'text-soluk/40',
          h.gun === bugun && 'underline decoration-2 underline-offset-4', secili === h.gun && 'outline-2 outline-offset-2 outline-ana']"
        :style="h.buAy ? { background: zemin(h.t) } : null" @click="secili = secili === h.gun ? '' : h.gun">{{ h.no }}<span v-if="h.buAy && ilacVar(h.gun)" class="absolute bottom-1 h-1.5 w-1.5 rounded-full" :class="h.t.length ? 'bg-white' : 'bg-ana'" /></button>
    </div>
    <div class="mt-4 flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm">
      <span v-for="t in ['doktor', 'asi']" :key="t" class="flex items-center gap-2"><span class="h-3.5 w-3.5 rounded" :style="{ background: TUR[t].renk }" />{{ TUR[t].ad }}</span>
      <span class="flex items-center gap-2"><span class="h-2 w-2 rounded-full bg-ana" />{{ TUR.ilac.ad }}</span>
    </div>
  </div>
</template>
