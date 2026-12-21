<script setup>
import Ikon from './Ikon.vue'
defineProps({ ikon: { type: String, default: 'takvim' }, mesaj: String })
</script>

<template>
  <div class="flex flex-col items-center gap-2 py-10 text-center text-soluk">
    <Ikon :ad="ikon" :boyut="40" />
    <p class="text-sm">{{ mesaj }}</p>
    <slot />
  </div>
</template>
