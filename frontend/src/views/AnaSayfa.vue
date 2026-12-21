<script setup>
import { ref, onMounted } from 'vue'
import Kart from '../components/Kart.vue'
import Rozet from '../components/Rozet.vue'
import Ikon from '../components/Ikon.vue'
import { apiGet, aktifKullanici } from '../api/istemci'
import { randevulariGetir } from '../api/randevu'
import { dozlar, tarihYaz } from '../veri/ornek'

const kullanici = aktifKullanici()
const gatewayDurum = ref('kontrol ediliyor…')
const siradakiRandevu = ref(null)

onMounted(async () => {
  try {
    gatewayDurum.value = (await apiGet('/api/health')).durum
  } catch {
    gatewayDurum.value = 'bağlanılamadı'
  }
  const bugun = new Date().toISOString().slice(0, 10)
  const { liste } = await randevulariGetir()
  siradakiRandevu.value = liste
    .filter((r) => r.durum !== 'GECTI' && r.tarih.slice(0, 10) >= bugun)
    .sort((a, b) => a.tarih.localeCompare(b.tarih))[0] ?? null
})

const siradakiDoz = dozlar.find((d) => d.Durum === 'BEKLIYOR')
</script>

<template>
  <div class="rounded-2xl bg-gradient-to-br from-ana to-ana-koyu p-5 text-white">
    <p class="text-sm opacity-80">Hoş geldin{{ kullanici ? `, ${kullanici.ad}` : '' }} 👋</p>
    <p class="mt-1 text-xl font-semibold">Bugün sağlığın için neler var?</p>
    <p class="mt-3 text-xs opacity-80">Sunucu: {{ gatewayDurum }}</p>
  </div>

  <Kart v-if="siradakiDoz" baslik="Sıradaki ilaç">
    <div class="flex items-center gap-3">
      <div class="rounded-xl bg-ana-acik p-2 text-ana"><Ikon ad="hap" /></div>
      <div class="flex-1">
        <p class="font-medium">{{ siradakiDoz.IlacAd }}</p>
        <p class="text-sm text-soluk">{{ tarihYaz(siradakiDoz.PlanlananZaman, true) }}</p>
      </div>
      <Rozet :durum="siradakiDoz.Durum" />
    </div>
  </Kart>

  <Kart v-if="siradakiRandevu" baslik="Yaklaşan randevu">
    <RouterLink to="/takvim" class="flex items-center gap-3">
      <div class="rounded-xl bg-ana-acik p-2 text-ana"><Ikon ad="doktor" /></div>
      <div class="flex-1">
        <p class="font-medium">{{ siradakiRandevu.doktor }}</p>
        <p class="text-sm text-soluk">{{ siradakiRandevu.brans }} · {{ tarihYaz(siradakiRandevu.tarih, siradakiRandevu.saatVar) }}</p>
      </div>
      <Rozet :durum="siradakiRandevu.durum" />
    </RouterLink>
  </Kart>
</template>
