<script setup>
import KilitEkran from './KilitEkran.vue'

defineProps({
  baslik: { type: String, default: 'Bu ekran kilitli' },
  mesaj: { type: String, default: 'Görüntülemek için giriş yap.' },
})
</script>

<template>
  <div class="relative min-h-[32rem] overflow-hidden rounded-2xl">
    <div class="pointer-events-none select-none space-y-4 blur-md" aria-hidden="true">
      <slot />
    </div>
    <KilitEkran :baslik="baslik" :mesaj="mesaj" />
  </div>
</template>
