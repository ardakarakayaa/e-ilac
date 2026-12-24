<script setup>
defineProps({ sekmeler: { type: Array, required: true } }) // [{ deger, etiket }]
const secili = defineModel({ type: String })
</script>

<template>
  <div class="flex rounded-xl bg-gray-100 p-1">
    <button v-for="s in sekmeler" :key="s.deger" type="button"
      @click="secili = s.deger"
      :class="secili === s.deger ? 'bg-yuzey text-ana shadow-sm' : 'text-soluk'"
      class="flex-1 rounded-lg py-2 text-sm font-medium transition">
      {{ s.etiket }}
    </button>
  </div>
</template>
