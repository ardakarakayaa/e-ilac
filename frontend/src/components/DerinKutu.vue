<script setup>
import Ikon from './Ikon.vue'
defineProps({ baslik: String, altBaslik: String, ikon: String })
</script>

<template>
  <section class="derin-kutu p-4">
    <div v-if="baslik" class="mb-3 flex items-center gap-3">
      <div v-if="ikon" class="shrink-0 rounded-xl bg-white p-2 text-[#b81b36] shadow-md"><Ikon :ad="ikon" :boyut="20" /></div>
      <div class="min-w-0 flex-1">
        <h2 class="font-semibold">{{ baslik }}</h2>
        <p v-if="altBaslik" class="truncate text-sm text-white/85">{{ altBaslik }}</p>
      </div>
      <slot name="sag" />
    </div>
    <slot />
  </section>
</template>
