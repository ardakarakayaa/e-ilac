<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import UstBar from './components/UstBar.vue'
import AltMenu from './components/AltMenu.vue'
import AnlikBildirim from './components/AnlikBildirim.vue'

const rota = useRoute()
const baslik = computed(() => rota.meta.baslik ?? 'e-İlaç')
</script>

<template>
  <div class="flex min-h-full flex-col">
    <UstBar :baslik="baslik" />
    <main class="mx-auto w-full max-w-xl flex-1 space-y-4 p-4 pb-28">
      <RouterView v-slot="{ Component, route }">
        <Transition name="sayfa" mode="out-in">
          <component :is="Component" :key="route.path" />
        </Transition>
      </RouterView>
    </main>
    <AltMenu />
    <AnlikBildirim />
  </div>
</template>
