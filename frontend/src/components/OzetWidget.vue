<script setup>
// Ana sayfanın üstündeki canlı günlük özet. Veriyi AnaSayfa yükler ve yeniler.
import { computed } from 'vue'
import Ikon from './Ikon.vue'
import { panelAcik } from '../yardimci/bildirimKutusu'
import { gunAnahtari, gundekiDozlar, gunEkle, siradakiDozlar } from '../yardimci/dozZamani'

const props = defineProps({
  ad: { type: String, default: '' },
  simdi: { type: Date, required: true },
  yukleniyor: Boolean,
  dozlar: { type: Array, default: null }, // null: doz bilgisi alınamadı
  ilaclar: { type: Array, default: null }, // bugün doz yoksa sıradaki günü göstermek için
  randevu: { type: Object, default: null },
  vital: { type: Object, default: null },
  okunmamis: { type: Number, default: 0 },
  baglantiSorunu: { type: String, default: '' },
  guncelleme: { type: Date, default: null },
})
defineEmits(['yenile'])

const selam = computed(() => {
  const s = props.simdi.getHours()
  if (s < 6) return 'İyi geceler'
  if (s < 12) return 'Günaydın'
  if (s < 18) return 'İyi günler'
  return 'İyi akşamlar'
})
// Dar ekrana sığsın diye soyadı yazılmaz.
const kisaAd = computed(() => props.ad.trim().split(/\s+/).slice(0, -1).join(' ') || props.ad)
const gunYazi = computed(() => props.simdi.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' }))
const saatYaz = (t) => new Date(t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })

const toplam = computed(() => props.dozlar?.length ?? 0)
const alinan = computed(() => (props.dozlar ?? []).filter((d) => ['ALINDI', 'GEC_ALINDI'].includes(d.durum)).length)
const kacan = computed(() => (props.dozlar ?? []).filter((d) => d.durum === 'KACIRILDI').length)
const yuzde = computed(() => (toplam.value ? Math.round((alinan.value / toplam.value) * 100) : 0))

// Bugünün ilaçları: aynı ilaç tek satır, saatleri yanında. Sırası gelen ilaç önce.
const DURUM = {
  ALINDI: { isaret: '✓', ad: 'alındı' }, GEC_ALINDI: { isaret: '✓', ad: 'geç alındı' },
  KACIRILDI: { isaret: '✕', ad: 'kaçırıldı' }, ATLANDI: { isaret: '–', ad: 'atlandı' }, BEKLIYOR: { isaret: '', ad: 'bekliyor' },
}
// Bugün hiç doz yoksa (örn. ilaç yarın başlıyorsa) sıradaki ilaçlı günün dozları gösterilir.
const sonrakiGun = computed(() => {
  if (!props.dozlar || props.dozlar.length) return ''
  return siradakiDozlar([], props.ilaclar, props.simdi)[0]?.planlananZaman.slice(0, 10) ?? ''
})
const gosterilenDozlar = computed(() => (sonrakiGun.value ? gundekiDozlar(props.ilaclar, sonrakiGun.value) : props.dozlar ?? []))
const yarinMi = computed(() => sonrakiGun.value === gunEkle(gunAnahtari(props.simdi), 1))
const sonrakiYazi = computed(() => (yarinMi.value ? 'Yarın' : new Date(`${sonrakiGun.value}T00:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })))
const listeBaslik = computed(() => (!sonrakiGun.value ? 'Bugünkü ilaçların' : `${sonrakiYazi.value} içeceğin ilaçlar`))
const bugunIlaclar = computed(() => {
  const m = new Map()
  for (const d of [...gosterilenDozlar.value].sort((x, y) => x.planlananZaman.localeCompare(y.planlananZaman))) {
    if (!m.has(d.ilacAd)) m.set(d.ilacAd, [])
    m.get(d.ilacAd).push(d)
  }
  const sira = (l) => l.find((d) => d.durum === 'BEKLIYOR')?.planlananZaman ?? '9'
  return [...m].map(([ad, dozlar]) => ({ ad, dozlar })).sort((x, y) => sira(x.dozlar).localeCompare(sira(y.dozlar)))
})
const dozBaslik = computed(() => {
  if (props.yukleniyor) return 'Yükleniyor…'
  if (!props.dozlar) return 'Doz bilgisi yok'
  if (sonrakiGun.value) return `İlaçların ${yarinMi.value ? 'yarın' : sonrakiYazi.value} başlıyor`
  if (!toplam.value) return 'Bugün ilacın yok'
  return `${toplam.value} dozdan ${alinan.value} tanesi alındı`
})

const randevuYazi = computed(() => {
  if (!props.randevu) return '—'
  const [y, a, g] = props.randevu.tarih.slice(0, 10).split('-').map(Number)
  const s = props.simdi
  const fark = Math.round((new Date(y, a - 1, g) - new Date(s.getFullYear(), s.getMonth(), s.getDate())) / 86400000)
  if (fark <= 0) return 'Bugün'
  return fark === 1 ? 'Yarın' : `${fark} gün`
})
const vitalDurum = { DUSUK: 'düşük', YUKSEK: 'yüksek', KRITIK: 'kritik' }
const vitalEtiket = computed(() => {
  if (!props.vital) return 'Ölçüm'
  const d = vitalDurum[props.vital.sonDurum]
  return d ? `${props.vital.ad} (${d})` : props.vital.ad
})
</script>

<template>
  <section class="ozet-kutu rounded-2xl bg-gradient-to-br from-ana to-ana-koyu p-4 text-white shadow-sm" aria-label="Günlük özet">
    <div class="flex items-center gap-3">
      <img src="/kapsul.png" width="52" height="52" alt="" decoding="async" class="shrink-0 object-contain drop-shadow-md" />
      <div class="min-w-0 flex-1">
        <p class="truncate text-lg font-semibold">{{ selam }}{{ kisaAd ? `, ${kisaAd}` : '' }}</p>
        <p class="text-sm opacity-90">{{ gunYazi }}</p>
      </div>
      <button type="button" class="-mr-1 min-h-11 shrink-0 rounded-xl px-1.5 text-xs active:bg-white/15 disabled:opacity-60"
        :disabled="yukleniyor" aria-label="Özeti yenile" @click="$emit('yenile')">
        ↻ {{ guncelleme ? saatYaz(guncelleme) : 'Yenile' }}
      </button>
    </div>

    <p v-if="baglantiSorunu" class="mt-2 rounded-lg bg-black/20 px-3 py-2 text-sm" role="status">{{ baglantiSorunu }}</p>

    <RouterLink to="/takvim" class="mt-3 block rounded-xl bg-white/15 p-3 active:bg-white/25">
      <div class="flex items-baseline justify-between gap-2">
        <p class="font-medium">{{ dozBaslik }}</p>
        <p v-if="toplam" class="text-sm font-semibold">%{{ yuzde }}</p>
      </div>
      <div v-if="toplam" class="mt-2 h-2 overflow-hidden rounded-full bg-black/25" role="progressbar"
        aria-label="Bugünkü doz ilerlemesi" :aria-valuenow="yuzde" aria-valuemin="0" aria-valuemax="100">
        <div class="h-full rounded-full bg-white transition-all duration-500" :style="{ width: `${yuzde}%` }"></div>
      </div>
      <p v-if="kacan" class="mt-2 text-sm font-medium">⚠ {{ kacan }} doz kaçırıldı</p>
      <div v-if="bugunIlaclar.length" class="mt-3 border-t border-white/25 pt-3">
        <p class="text-xs opacity-90">{{ listeBaslik }}</p>
        <ul class="mt-1.5 space-y-2.5">
          <li v-for="i in bugunIlaclar" :key="i.ad" class="flex items-start gap-2">
            <Ikon ad="hap" :boyut="20" class="mt-0.5 shrink-0" />
            <div class="min-w-0 flex-1">
              <p class="break-words text-sm font-semibold leading-snug">{{ i.ad }}</p>
              <p class="mt-1 flex flex-wrap gap-1.5">
                <span v-for="d in i.dozlar" :key="d.dozId" class="rounded-lg px-2 py-0.5 text-xs font-semibold tabular-nums"
                  :class="['BEKLIYOR', 'PLANLANDI'].includes(d.durum) ? 'bg-white text-[#b81b36]' : 'bg-black/25'">{{ saatYaz(d.planlananZaman) }} {{ (DURUM[d.durum] ?? DURUM.BEKLIYOR).isaret }}<span class="sr-only"> {{ (DURUM[d.durum] ?? DURUM.BEKLIYOR).ad }}</span></span>
              </p>
            </div>
          </li>
        </ul>
      </div>
    </RouterLink>

    <div class="mt-2 grid grid-cols-3 gap-2 text-center">
      <RouterLink to="/takvim" class="min-w-0 rounded-xl bg-white/15 px-1 py-2.5 active:bg-white/25">
        <p class="truncate text-base font-semibold">{{ randevuYazi }}</p>
        <p class="truncate text-xs">Randevu</p>
      </RouterLink>
      <RouterLink to="/takip?sekme=vital" class="min-w-0 rounded-xl bg-white/15 px-1 py-2.5 active:bg-white/25">
        <p class="truncate text-base font-semibold">{{ vital ? vital.sonDeger : '—' }} <span v-if="vital" class="text-xs font-normal">{{ vital.birim }}</span></p>
        <p class="truncate text-xs">{{ vitalEtiket }}</p>
      </RouterLink>
      <button type="button" class="min-w-0 rounded-xl bg-white/15 px-1 py-2.5 active:bg-white/25" @click="panelAcik = true">
        <p class="truncate text-base font-semibold">{{ okunmamis }}</p>
        <p class="truncate text-xs">Bildirim</p>
      </button>
    </div>
  </section>
</template>
