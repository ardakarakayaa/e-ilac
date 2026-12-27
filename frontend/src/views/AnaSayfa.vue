<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import DerinKutu from '../components/DerinKutu.vue'
import Rozet from '../components/Rozet.vue'
import Ikon from '../components/Ikon.vue'
import OzetWidget from '../components/OzetWidget.vue'
import Kronometre from '../components/Kronometre.vue'
import { apiGet, aktifKullanici, bugunYerel, oturumVar } from '../api/istemci'
import { randevulariGetir } from '../api/randevu'
import { bugunkuDozlar } from '../api/doz'
import { hastaIlaclari } from '../api/yakin'
import { vitaller } from '../api/takip'
import { okunmamisSayisi as okunmamis } from '../yardimci/bildirimKutusu'
import { tarihYaz } from '../veri/ornek'
import { yeniYilAcik } from '../yardimci/yeniYil'

const kullanici = aktifKullanici()
const YENILEME_MS = 60000
const simdi = ref(new Date())
const yukleniyor = ref(false)
const guncelleme = ref(null)
const baglantiSorunu = ref('')
const dozlar = ref(null)
const siradakiRandevu = ref(null)
const ilaclar = ref(null)
const sonVital = ref(null)
const ornekNotu = ref('')
const yuklemeHatasi = ref('')

async function saglikYukle() {
  try {
    const s = await apiGet('/api/health')
    baglantiSorunu.value = s.durum === 'DEGRADED' ? 'Bazı hizmetler şu an çalışmıyor.' : ''
  } catch {
    baglantiSorunu.value = 'Sunucuya bağlanılamadı. Bilgiler güncel olmayabilir.'
  }
}

async function listeleriYukle() {
  const bugun = bugunYerel()
  const [r, d, i] = await Promise.all([randevulariGetir(), bugunkuDozlar(), oturumVar() ? hastaIlaclari().catch(() => null) : null])
  ilaclar.value = i?.ilaclar ?? null
  ornekNotu.value = r.kaynak === 'ornek' || d.kaynak === 'ornek' ? 'Örnek veri gösteriliyor (giriş yapılmadı).' : ''
  yuklemeHatasi.value = r.kaynak === 'hata' || d.kaynak === 'hata' ? r.neden || d.neden || 'Veriler alınamadı.' : ''
  siradakiRandevu.value = (r.liste ?? [])
    .filter((x) => !['GECTI', 'IPTAL', 'TAMAMLANDI'].includes(x.durum) && x.tarih.slice(0, 10) >= bugun)
    .sort((a, b) => a.tarih.localeCompare(b.tarih))[0] ?? null
  dozlar.value = d.kaynak === 'hata' ? null : d.liste ?? []
  if (r.kaynak !== 'hata' && d.kaynak !== 'hata') guncelleme.value = new Date()
}

async function takipYukle() {
  if (!oturumVar()) return
  try {
    const v = await vitaller(30)
    sonVital.value = v.turler?.[0] ?? null
  } catch { /* ölçüm yoksa kart gizlenir */ }
}

async function yenile() {
  if (yukleniyor.value) return
  yukleniyor.value = true
  simdi.value = new Date()
  try {
    await Promise.all([saglikYukle(), listeleriYukle(), takipYukle()])
  } finally {
    yukleniyor.value = false
  }
}

// Ekran açıkken dakikada bir, uygulamaya geri dönülünce hemen yenilenir.
const gorunurseYenile = () => { if (!document.hidden) yenile() }
let zamanlayici
onMounted(() => {
  yenile()
  zamanlayici = setInterval(gorunurseYenile, YENILEME_MS)
  document.addEventListener('visibilitychange', gorunurseYenile)
})
onUnmounted(() => {
  clearInterval(zamanlayici)
  document.removeEventListener('visibilitychange', gorunurseYenile)
})
</script>

<template>
  <div class="space-y-4">
  <OzetWidget :ad="kullanici?.ad" :simdi="simdi" :yukleniyor="yukleniyor && !guncelleme" :dozlar="dozlar" :ilaclar="ilaclar"
    :randevu="siradakiRandevu" :vital="sonVital" :okunmamis="okunmamis" :baglanti-sorunu="baglantiSorunu"
    :guncelleme="guncelleme" @yenile="yenile" />

  <p v-if="yeniYilAcik" class="rounded-xl bg-ana-acik px-4 py-2 text-center text-sm font-medium text-ana">Mutlu yıllar · sağlıklı bir yıl dileriz</p>
  <p v-if="ornekNotu" class="rounded-xl bg-uyari-acik px-4 py-2 text-sm text-uyari">{{ ornekNotu }}</p>
  <p v-if="yuklemeHatasi" class="text-sm text-hata">{{ yuklemeHatasi }}</p>

  <Kronometre v-if="oturumVar() && (guncelleme || !yukleniyor)" :dozlar="dozlar" :ilaclar="ilaclar" @yenile="yenile" />

  <DerinKutu v-if="siradakiRandevu" ikon="doktor" baslik="Yaklaşan randevu">
    <RouterLink to="/takvim" class="derin-ic flex items-center gap-3 px-3 py-3">
      <div class="min-w-0 flex-1">
        <p class="font-medium">{{ siradakiRandevu.doktor ?? siradakiRandevu.brans }}</p>
        <p class="text-sm text-white/85">{{ siradakiRandevu.brans }} · {{ tarihYaz(siradakiRandevu.tarih, !!siradakiRandevu.saat) }}</p>
      </div>
      <Rozet :durum="siradakiRandevu.durum" />
    </RouterLink>
  </DerinKutu>

  <DerinKutu v-if="sonVital" ikon="tansiyon" baslik="Son ölçüm" :alt-baslik="sonVital.ad">
    <RouterLink to="/takip?sekme=vital" class="derin-ic flex items-center justify-between gap-3 px-3 py-3">
      <p class="text-2xl font-semibold">{{ sonVital.sonDeger }} <span class="text-base font-normal text-white/80">{{ sonVital.birim }}</span></p>
      <Rozet :durum="sonVital.sonDurum" />
    </RouterLink>
  </DerinKutu>

  <div class="grid grid-cols-2 gap-3">
    <RouterLink to="/takip" class="derin-kutu motif-kisiler flex min-h-32 flex-col p-3.5">
      <span class="rounded-xl bg-white p-2 text-[#b81b36] shadow-md self-start"><Ikon ad="kalp" :boyut="22" /></span>
      <span class="mt-auto block font-semibold leading-tight">Takip</span>
      <span class="mt-1 flex items-end justify-between gap-1 text-xs text-white/90"><span>İlaç, ölçüm ve yakın</span><span aria-hidden="true">›</span></span>
    </RouterLink>
    <RouterLink to="/ilac" class="derin-kutu motif-kapsul flex min-h-32 flex-col p-3.5">
      <span class="rounded-xl bg-white p-2 text-[#b81b36] shadow-md self-start"><Ikon ad="hap" :boyut="22" /></span>
      <span class="mt-auto block font-semibold leading-tight">İlaç tanıma</span>
      <span class="mt-1 flex items-end justify-between gap-1 text-xs text-white/90"><span>Barkod, ad ve stok</span><span aria-hidden="true">›</span></span>
    </RouterLink>
    <RouterLink to="/raporlar" class="derin-kutu motif-kagitlar col-span-2 flex min-h-28 flex-col p-3.5">
      <span class="rounded-xl bg-white p-2 text-[#b81b36] shadow-md self-start"><Ikon ad="grafik" :boyut="22" /></span>
      <span class="mt-auto block font-semibold leading-tight">Raporlarım</span>
      <span class="mt-1 flex items-end justify-between gap-1 text-xs text-white/90"><span>İlaç uyumu, aşı ve randevu özeti</span><span aria-hidden="true">›</span></span>
    </RouterLink>
  </div>
  </div>
</template>
