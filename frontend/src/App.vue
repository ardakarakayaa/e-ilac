<script setup>
import { computed, onMounted, onUnmounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import UstBar from './components/UstBar.vue'
import AltMenu from './components/AltMenu.vue'
import AnlikBildirim from './components/AnlikBildirim.vue'
import DozAldimKatman from './components/DozAldimKatman.vue'
import YeniYilSus from './components/YeniYilSus.vue'
import { oturumKullanici, oturumVar } from './api/istemci'
import { telefonBildirimleriniBaslat, telefonBildirimleriniDurdur } from './yardimci/telefonBildirim'
import { dozHatirlat } from './yardimci/dozHatirlatma'
import { bugunkuDozlar } from './api/doz'

const rota = useRoute()
const baslik = computed(() => rota.meta.baslik ?? 'e-İlaç')

function bildirimleriAyarla() {
  if (oturumVar()) telefonBildirimleriniBaslat()
  else telefonBildirimleriniDurdur()
}

async function aldimRotasiniIsle() {
  const id = String(rota.query.aldim || '')
  if (!id) return
  try {
    const y = await bugunkuDozlar()
    const d = (y.liste ?? []).find((x) => String(x.dozId) === id)
    dozHatirlat(d || { dozId: id, ilacAd: 'Sıradaki ilaç' })
  } catch {
    dozHatirlat({ dozId: id, ilacAd: 'Sıradaki ilaç' })
  }
}

onMounted(() => {
  bildirimleriAyarla()
  aldimRotasiniIsle()
})
onUnmounted(telefonBildirimleriniDurdur)
watch(oturumKullanici, bildirimleriAyarla)
watch(() => rota.query.aldim, aldimRotasiniIsle)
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
    <DozAldimKatman />
    <YeniYilSus />
  </div>
</template>
