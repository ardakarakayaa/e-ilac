<script setup>
defineProps({
  tur: { type: String, default: 'ana' }, // ana | ikincil | hayalet
  tamGenislik: Boolean,
  type: { type: String, default: 'button' },
})
const sinif = {
  ana: 'bg-ana text-white shadow-sm active:bg-ana-koyu',
  ikincil: 'border border-ana/35 bg-yuzey text-ana active:bg-ana-acik',
  hayalet: 'bg-transparent text-ana active:bg-ana-acik',
}
</script>

<template>
  <button :type="type"
    :class="[sinif[tur], tamGenislik && 'w-full']"
    class="inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:opacity-50">
    <slot />
  </button>
</template>
