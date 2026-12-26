<script setup>
import { ref, onMounted } from 'vue'
import Kart from '../components/Kart.vue'
import Rozet from '../components/Rozet.vue'
import Ikon from '../components/Ikon.vue'
import Logo from '../components/Logo.vue'
import { apiGet, aktifKullanici, bugunYerel, oturumVar } from '../api/istemci'
import { randevulariGetir } from '../api/randevu'
import { bugunkuDozlar } from '../api/doz'
import { bildirimler, vitaller } from '../api/takip'
import { tarihYaz } from '../veri/ornek'

const kullanici = aktifKullanici()
const gatewayDurum = ref('kontrol ediliyor…')
const siradakiRandevu = ref(null)
const siradakiDoz = ref(null)
const okunmamis = ref(0)
const sonVital = ref(null)
const ornekNotu = ref('')
const yuklemeHatasi = ref('')

onMounted(async () => {
  try {
    const s = await apiGet('/api/health')
    gatewayDurum.value = s.durum === 'DEGRADED' ? 'kısmen çalışıyor' : (s.durum || 'UP')
  } catch {
    gatewayDurum.value = 'bağlanılamadı'
  }
  const bugun = bugunYerel()
  const [r, d] = await Promise.all([randevulariGetir(), bugunkuDozlar()])
  if (r.kaynak === 'ornek' || d.kaynak === 'ornek') ornekNotu.value = 'Örnek veri gösteriliyor (giriş yapılmadı).'
  if (r.kaynak === 'hata' || d.kaynak === 'hata') yuklemeHatasi.value = r.neden || d.neden || 'Veriler alınamadı.'
  siradakiRandevu.value = (r.liste ?? [])
    .filter((x) => !['GECTI', 'IPTAL', 'TAMAMLANDI'].includes(x.durum) && x.tarih.slice(0, 10) >= bugun)
    .sort((a, b) => a.tarih.localeCompare(b.tarih))[0] ?? null
  siradakiDoz.value = (d.liste ?? []).find((x) => x.durum === 'BEKLIYOR') ?? null
  if (!oturumVar()) return
  try {
    const kutu = await bildirimler(true)
    okunmamis.value = kutu.okunmamisSayisi ?? 0
  } catch { /* takip servisi kapalıysa ana sayfa yine açılsın */ }
  try {
    const v = await vitaller(30)
    sonVital.value = v.turler?.[0] ?? null
  } catch { /* ölçüm yoksa kart gizlenir */ }
})
</script>

<template>
  <div class="space-y-4">
  <div class="flex items-center gap-4 rounded-2xl bg-gradient-to-br from-ana to-ana-koyu p-5 text-white">
    <Logo :boyut="64" />
    <div class="min-w-0">
      <p class="text-sm opacity-80">Hoş geldin{{ kullanici ? `, ${kullanici.ad}` : '' }} 👋</p>
      <p class="mt-1 text-xl font-semibold">Bugün sağlığın için neler var?</p>
      <p class="mt-3 text-xs opacity-80">Sunucu: {{ gatewayDurum }}</p>
    </div>
  </div>

  <p v-if="ornekNotu" class="rounded-xl bg-uyari-acik px-4 py-2 text-sm text-uyari">{{ ornekNotu }}</p>
  <p v-if="yuklemeHatasi" class="text-sm text-hata">{{ yuklemeHatasi }}</p>

  <Kart v-if="siradakiDoz" baslik="Sıradaki ilaç">
    <RouterLink to="/takvim" class="flex items-center gap-3">
      <div class="rounded-xl bg-ana-acik p-2 text-ana"><Ikon ad="hap" /></div>
      <div class="flex-1">
        <p class="font-medium">{{ siradakiDoz.ilacAd }}</p>
        <p class="text-sm text-soluk">{{ tarihYaz(siradakiDoz.planlananZaman, true) }}</p>
      </div>
      <Rozet :durum="siradakiDoz.durum" />
    </RouterLink>
  </Kart>

  <Kart v-if="siradakiRandevu" baslik="Yaklaşan randevu">
    <RouterLink to="/takvim" class="flex items-center gap-3">
      <div class="rounded-xl bg-ana-acik p-2 text-ana"><Ikon ad="doktor" /></div>
      <div class="flex-1">
        <p class="font-medium">{{ siradakiRandevu.doktor ?? siradakiRandevu.brans }}</p>
        <p class="text-sm text-soluk">{{ siradakiRandevu.brans }} · {{ tarihYaz(siradakiRandevu.tarih, !!siradakiRandevu.saat) }}</p>
      </div>
      <Rozet :durum="siradakiRandevu.durum" />
    </RouterLink>
  </Kart>

  <Kart v-if="sonVital" baslik="Son ölçüm" :alt-baslik="sonVital.ad">
    <RouterLink to="/takip" class="flex items-center justify-between gap-3">
      <p class="text-2xl font-semibold">{{ sonVital.sonDeger }} <span class="text-base font-normal text-soluk">{{ sonVital.birim }}</span></p>
      <Rozet :durum="sonVital.sonDurum" />
    </RouterLink>
  </Kart>

  <RouterLink to="/takip" class="block">
    <Kart baslik="Takip" :alt-baslik="okunmamis ? `${okunmamis} okunmamış bildirim` : 'Ölçüm, raporlu ilaç, bildirim ve yakın özeti'">
      <span class="text-sm font-medium text-ana">Takibi aç →</span>
    </Kart>
  </RouterLink>

  <RouterLink to="/ilac" class="block">
    <Kart baslik="İlaç tanıma" alt-baslik="Barkod, ad, prospektüs özeti ve eczane stoğu">
      <span class="text-sm font-medium text-ana">İlacı tanı →</span>
    </Kart>
  </RouterLink>

  <RouterLink to="/raporlar" class="block">
    <Kart baslik="Raporlarım" alt-baslik="İlaç uyumu, aşı durumu ve randevu özetin">
      <span class="text-sm font-medium text-ana">Raporları aç →</span>
    </Kart>
  </RouterLink>
  </div>
</template>
