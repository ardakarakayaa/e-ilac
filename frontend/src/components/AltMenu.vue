<script setup>
import { computed } from 'vue'
import Ikon from './Ikon.vue'
import { eczaciMi, oturumSurumu } from '../api/istemci'

const temel = [
  { yol: '/', etiket: 'Ana', ikon: 'ev' },
  { yol: '/takvim', etiket: 'Takvim', ikon: 'takvim' },
  { yol: '/takip', etiket: 'Takip', ikon: 'kalp' },
  { yol: '/ilac', etiket: 'İlaç', ikon: 'hap' },
  { yol: '/raporlar', etiket: 'Rapor', ikon: 'grafik' },
  { yol: '/profil', etiket: 'Profil', ikon: 'kisi' },
]
// Menü en fazla 7 öğe olsun diye: eczacıya "Eczacı" paneli, diğerlerine "Ayırtma" (Ayırtmalarım) eklenir.
const ogeler = computed(() => {
  void oturumSurumu.value // giriş/çıkışta yeniden hesapla
  const ek = eczaciMi()
    ? { yol: '/eczaci', etiket: 'Eczacı', ikon: 'eczane' }
    : { yol: '/ayirtmalarim', etiket: 'Ayırtma', ikon: 'saat' }
  return [...temel.slice(0, 4), ek, ...temel.slice(4)]
})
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
