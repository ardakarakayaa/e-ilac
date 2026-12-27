<script setup>
defineProps({ acik: Boolean, etiket: { type: String, required: true }, disabled: Boolean, acikZemin: Boolean })
defineEmits(['degis'])
</script>

<template>
  <button type="button" role="switch" :aria-checked="acik" :aria-label="etiket" :disabled="disabled"
    class="flex h-11 w-14 shrink-0 items-center justify-center disabled:opacity-50" @click="$emit('degis', !acik)">
    <span class="flex h-7 w-12 items-center rounded-full p-1 transition" :class="acikZemin ? (acik ? 'bg-ana' : 'bg-soluk/50') : acik ? 'bg-white' : 'bg-black/35'">
      <span class="h-5 w-5 rounded-full transition" :class="[acik && 'translate-x-5', acik && !acikZemin ? 'bg-[#b81b36]' : 'bg-white']" />
    </span>
  </button>
</template>
