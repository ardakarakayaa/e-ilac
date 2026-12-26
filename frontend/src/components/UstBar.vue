<script setup>
import { ref } from 'vue'
import Ikon from './Ikon.vue'
import Logo from './Logo.vue'
import { temaDegistir, temaOku } from '../yardimci/tema'

defineProps({ baslik: { type: String, default: 'e-İlaç' } })
const tema = ref(temaOku())
function degistir() {
  tema.value = temaDegistir()
}
</script>

<template>
  <header class="guvenli-ust sticky top-0 z-10 bg-ana text-white shadow-sm">
    <div class="flex h-14 items-center justify-between px-4">
      <div class="flex min-w-0 items-center gap-2">
        <Logo :boyut="32" />
        <h1 class="truncate text-lg font-semibold">{{ baslik }}</h1>
      </div>
      <div class="flex items-center gap-2">
        <slot name="sag" />
        <button type="button" class="tema-dugme" :class="{ koyu: tema === 'koyu' }"
          role="switch" :aria-checked="tema === 'koyu'"
          :aria-label="tema === 'koyu' ? 'Açık temaya geç' : 'Koyu temaya geç'"
          @click="degistir">
          <span class="tema-dugme-iz" aria-hidden="true">
            <Ikon ad="gunes" :boyut="12" />
            <Ikon ad="ay" :boyut="12" />
          </span>
          <span class="tema-dugme-topuz" aria-hidden="true">
            <Ikon :ad="tema === 'koyu' ? 'ay' : 'gunes'" :boyut="13" />
          </span>
        </button>
      </div>
    </div>
  </header>
</template>
