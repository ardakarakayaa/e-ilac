<script setup>
defineOptions({ inheritAttrs: false })
defineProps({ baslik: String, altBaslik: String })
</script>

<template>
  <section v-bind="$attrs" class="rounded-2xl bg-yuzey p-4 shadow-sm">
    <div v-if="baslik" class="mb-3">
      <h2 class="font-semibold">{{ baslik }}</h2>
      <p v-if="altBaslik" class="text-sm text-soluk">{{ altBaslik }}</p>
    </div>
    <slot />
  </section>
</template>
