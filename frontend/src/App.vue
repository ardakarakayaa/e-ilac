<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import UstBar from './components/UstBar.vue'
import AltMenu from './components/AltMenu.vue'

const rota = useRoute()
const baslik = computed(() => rota.meta.baslik ?? 'e-İlaç')
</script>

<template>
  <div class="flex min-h-full flex-col">
    <UstBar :baslik="baslik" />
    <main class="mx-auto w-full max-w-xl flex-1 space-y-4 p-4 pb-28">
      <RouterView />
    </main>
    <AltMenu />
  </div>
</template>
