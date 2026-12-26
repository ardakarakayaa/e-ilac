<script setup>
defineProps({
  boyut: { type: Number, default: 36 },
  etiket: { type: String, default: '' },
})
</script>

<template>
  <img
    src="/logo.png"
    :width="boyut"
    :height="boyut"
    :alt="etiket"
    decoding="async"
    class="shrink-0 object-contain"
  />
</template>
