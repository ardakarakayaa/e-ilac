<script setup>
import { computed } from 'vue'
import { yeniYilAcik } from '../yardimci/yeniYil'
import { tema } from '../yardimci/tema'

const susler = Array.from({ length: 12 }, (_, i) => ({
  i,
  sol: `${(i * 23 + 9) % 100}%`,
  gecikme: `${(i % 6) * 0.7}s`,
  sure: `${9 + (i % 5)}s`,
  boyut: 26 + (i % 4) * 4,
  egim: `${(i % 5) * 10 - 20}deg`,
}))

const koyu = computed(() => tema.value === 'koyu')
const SAP = 'M8 44V18A8 8 0 0 1 22 18v6'
</script>

<template>
  <div v-if="yeniYilAcik" class="yeni-yil-sus" aria-hidden="true">
    <template v-if="koyu">
      <svg
        v-for="t in susler"
        :key="`kar-${t.i}`"
        class="yeni-yil-kar"
        viewBox="0 0 24 24"
        :style="{ left: t.sol, animationDelay: t.gecikme, animationDuration: t.sure, width: `${t.boyut}px`, height: `${t.boyut}px` }"
      >
        <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.4">
          <path d="M12 1.8v20.4M3.2 6.8l17.6 10.4M3.2 17.2l17.6-10.4" />
          <path d="M12 5.4 9.2 3.4M12 5.4l2.8-2M12 18.6l-2.8 2M12 18.6l2.8 2" />
          <path d="M6.2 8.6 3.6 7.8M6.2 8.6 5.2 11.2M17.8 15.4l2.6.8M17.8 15.4l1-2.6" />
          <path d="M6.2 15.4 3.6 16.2M6.2 15.4 5.2 12.8M17.8 8.6l2.6-.8M17.8 8.6l1 2.6" />
        </g>
      </svg>
    </template>
    <template v-else>
      <svg
        v-for="t in susler"
        :key="`seker-${t.i}`"
        class="yeni-yil-seker"
        viewBox="0 0 28 48"
        :style="{ left: t.sol, animationDelay: t.gecikme, animationDuration: t.sure, width: `${Math.round(t.boyut * 0.72)}px`, height: `${Math.round(t.boyut * 1.55)}px`, '--egim': t.egim }"
      >
        <path :d="SAP" fill="none" stroke="#9b1830" stroke-width="7.2" stroke-linecap="round" />
        <path :d="SAP" fill="none" stroke="#fff" stroke-width="5.6" stroke-linecap="round" />
        <path :d="SAP" fill="none" stroke="#c41e3a" stroke-width="5.6" stroke-linecap="butt" stroke-dasharray="3.4 3.4" />
      </svg>
    </template>
  </div>
</template>
