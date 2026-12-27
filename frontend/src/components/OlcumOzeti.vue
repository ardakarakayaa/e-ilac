<script setup>
// Yalnız görünüm: Takip ekranındaki ölçümleri kare kutularda gösterir, dokununca aşağıdaki kartına kaydırır.
import Ikon from './Ikon.vue'
defineProps({ turler: { type: Array, required: true }, gun: { type: Number, default: 30 } })

const ETIKET = { NORMAL: 'Normal', KRITIK: 'Kritik', DUSUK: 'Düşük', YUKSEK: 'Yüksek' }
function ikon(t) {
  const ad = `${t.kod} ${t.ad}`.toLocaleLowerCase('tr-TR')
  if (/nab|kalp/.test(ad)) return 'kalp'
  if (/şeker|seker|glukoz/.test(ad)) return 'damla'
  if (/tansiyon/.test(ad)) return 'tansiyon'
  return 'grafik'
}
const git = (kod) => document.getElementById(`olcum-${kod}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
</script>

<template>
  <div class="grid grid-cols-2 gap-3">
    <button v-for="(t, i) in turler" :key="t.kod" type="button"
      class="derin-kutu flex flex-col p-3.5 text-left transition active:scale-[0.98]"
      :class="turler.length % 2 && i === turler.length - 1 ? 'col-span-2 min-h-40' : 'aspect-square'"
      @click="git(t.kod)">
      <span class="flex items-start justify-between gap-2">
        <span class="rounded-xl bg-white p-2 text-[#b81b36] shadow-md"><Ikon :ad="ikon(t)" :boyut="22" /></span>
        <span class="rounded-full px-2.5 py-1 text-xs font-semibold"
          :class="t.sonDurum === 'NORMAL' ? 'bg-white/20' : 'bg-white text-[#b81b36]'">{{ t.sonDurum === 'NORMAL' ? '✓' : '⚠' }} {{ ETIKET[t.sonDurum] ?? t.sonDurum }}</span>
      </span>
      <span class="mt-auto block font-medium leading-tight">{{ t.ad }}</span>
      <span class="mt-1 block"><span class="text-3xl font-bold leading-none">{{ t.sonDeger }}</span> <span class="text-sm text-white/90">{{ t.birim }}</span></span>
      <span class="mt-1.5 flex justify-between gap-1 text-xs text-white/90">
        <span>{{ t.kritikSayisi > 0 ? `${gun} günde ${t.kritikSayisi} kritik` : `Ortalama ${t.ortalama}` }}</span><span aria-hidden="true">⌄</span>
      </span>
    </button>
  </div>
</template>
