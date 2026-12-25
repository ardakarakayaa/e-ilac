<script setup>
import { computed } from 'vue'
import Ikon from './Ikon.vue'

const temel = [
  { yol: '/', etiket: 'Ana', ikon: 'ev' },
  { yol: '/takvim', etiket: 'Takvim', ikon: 'takvim' },
  { yol: '/takip', etiket: 'Takip', ikon: 'kalp' },
  { yol: '/ilac', etiket: 'İlaç', ikon: 'hap' },
  { yol: '/raporlar', etiket: 'Rapor', ikon: 'grafik' },
  { yol: '/profil', etiket: 'Profil', ikon: 'kisi' },
]
const ogeler = computed(() => [...temel.slice(0, 4), { yol: '/ayirtmalarim', etiket: 'Ayırtma', ikon: 'saat' }, ...temel.slice(4)])
</script>

<template>
  <nav class="guvenli-alt fixed inset-x-0 bottom-0 z-10 border-t border-gray-200 bg-yuzey">
    <ul class="mx-auto flex max-w-xl">
      <li v-for="o in ogeler" :key="o.yol" class="flex-1">
        <RouterLink :to="o.yol"
          class="flex flex-col items-center gap-0.5 py-2 text-[10px] leading-tight text-soluk sm:text-xs"
          exact-active-class="!text-ana font-semibold">
          <Ikon :ad="o.ikon" :boyut="20" />
          {{ o.etiket }}
        </RouterLink>
      </li>
    </ul>
  </nav>
</template>
