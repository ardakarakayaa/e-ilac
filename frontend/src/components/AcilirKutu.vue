<script setup>
// Yalnız görünüm: başlığa dokununca içeriği açılan satır.
import Ikon from './Ikon.vue'
defineProps({ baslik: { type: String, required: true }, altBaslik: { type: String, default: '' }, ikon: { type: String, required: true } })
</script>

<template>
  <details class="group">
    <summary class="flex cursor-pointer list-none items-center gap-3 rounded-2xl bg-yuzey p-3.5 shadow-sm active:bg-ana-acik [&::-webkit-details-marker]:hidden">
      <span class="shrink-0 rounded-xl bg-gradient-to-br from-[#cf2742] to-[#8a142a] p-2 text-white shadow-md"><Ikon :ad="ikon" :boyut="22" /></span>
      <span class="min-w-0 flex-1">
        <span class="block font-semibold">{{ baslik }}</span>
        <span class="block text-xs text-soluk">{{ altBaslik }}</span>
      </span>
      <span class="text-xl text-ana transition-transform group-open:rotate-180" aria-hidden="true">⌄</span>
    </summary>
    <div class="mt-2"><slot /></div>
  </details>
</template>
