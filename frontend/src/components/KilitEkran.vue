<script setup>
import { useRouter } from 'vue-router'
import Ikon from './Ikon.vue'
import Buton from './Buton.vue'

defineProps({
  baslik: { type: String, default: 'Bu ekran kilitli' },
  mesaj: { type: String, default: 'Görüntülemek için giriş yap.' },
})

const yonlendirici = useRouter()
const giriseGit = () => yonlendirici.push('/profil')
</script>

<template>
  <div class="absolute inset-0 z-10 flex items-center justify-center px-4">
    <div class="w-full max-w-xs rounded-2xl border border-cizgi bg-yuzey/95 px-6 py-8 text-center shadow-lg">
      <div class="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-ana-acik text-ana">
        <Ikon ad="kilit" :boyut="36" />
      </div>
      <h2 class="text-lg font-semibold">{{ baslik }}</h2>
      <p class="mt-2 text-sm text-soluk">{{ mesaj }}</p>
      <Buton class="mt-6" tam-genislik @click="giriseGit">Giriş yap</Buton>
    </div>
  </div>
</template>
