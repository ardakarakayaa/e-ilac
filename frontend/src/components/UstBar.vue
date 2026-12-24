<script setup>
defineProps({ baslik: { type: String, default: 'e-İlaç' } })
</script>

<template>
  <header class="guvenli-ust sticky top-0 z-10 bg-ana text-white shadow-sm">
    <div class="flex h-14 items-center justify-between px-4">
      <h1 class="text-lg font-semibold">{{ baslik }}</h1>
      <slot name="sag" />
    </div>
  </header>
</template>
