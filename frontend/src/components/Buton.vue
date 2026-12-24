<script setup>
defineProps({
  tur: { type: String, default: 'ana' }, // ana | ikincil | hayalet
  tamGenislik: Boolean,
  type: { type: String, default: 'button' },
})
const sinif = {
  ana: 'bg-ana text-white active:bg-ana-koyu',
  ikincil: 'bg-ana-acik text-ana-koyu active:opacity-80',
  hayalet: 'bg-transparent text-ana active:bg-ana-acik',
}
</script>

<template>
  <button :type="type"
    :class="[sinif[tur], tamGenislik && 'w-full']"
    class="inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition disabled:opacity-50">
    <slot />
  </button>
</template>
