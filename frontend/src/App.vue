<script setup>
import { computed, onMounted, onUnmounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import UstBar from './components/UstBar.vue'
import AltMenu from './components/AltMenu.vue'
import AnlikBildirim from './components/AnlikBildirim.vue'
import { oturumKullanici, oturumVar } from './api/istemci'
import { telefonBildirimleriniBaslat, telefonBildirimleriniDurdur } from './yardimci/telefonBildirim'

const rota = useRoute()
const baslik = computed(() => rota.meta.baslik ?? 'e-İlaç')

function bildirimleriAyarla() {
  if (oturumVar()) telefonBildirimleriniBaslat()
  else telefonBildirimleriniDurdur()
}

onMounted(bildirimleriAyarla)
onUnmounted(telefonBildirimleriniDurdur)
watch(oturumKullanici, bildirimleriAyarla)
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
