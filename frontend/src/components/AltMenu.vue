<script setup>
import Ikon from './Ikon.vue'

const ogeler = [
  { yol: '/', etiket: 'Ana Sayfa', ikon: 'ev' },
  { yol: '/takvim', etiket: 'Takvim', ikon: 'takvim' },
  { yol: '/raporlar', etiket: 'Raporlar', ikon: 'grafik' },
  { yol: '/profil', etiket: 'Profil', ikon: 'kisi' },
]
</script>

<template>
  <nav class="guvenli-alt fixed inset-x-0 bottom-0 z-10 border-t border-gray-200 bg-yuzey">
    <ul class="mx-auto flex max-w-xl">
      <li v-for="o in ogeler" :key="o.yol" class="flex-1">
        <RouterLink :to="o.yol"
          class="flex flex-col items-center gap-0.5 py-2 text-xs text-soluk"
          exact-active-class="!text-ana font-semibold">
          <Ikon :ad="o.ikon" />
          {{ o.etiket }}
        </RouterLink>
      </li>
    </ul>
  </nav>
</template>
