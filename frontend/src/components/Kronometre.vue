<script setup>
// Ana ekran: sıradaki ilaca kalan süre. Süre dolunca "Aldım" çıkar ve bildirim tetiklenir.
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import DerinKutu from './DerinKutu.vue'
import Ikon from './Ikon.vue'
import Anahtar from './Anahtar.vue'
import { dozAlindi, dozErtele } from '../api/doz'
import { yakinGuncelle, yakinlar } from '../api/yakin'
import { bildir } from '../yardimci/anlik'
import { dozTara } from '../yardimci/telefonBildirim'
import { gunAnahtari, gundekiDozlar, gunEkle, saatYaz, siradakiDozlar } from '../yardimci/dozZamani'

const props = defineProps({
  dozlar: { type: Array, default: null }, // bugünün dozları; null: alınamadı
  ilaclar: { type: Array, default: null },
})
const emit = defineEmits(['yenile'])

const simdi = ref(new Date())
let saat
onMounted(() => { saat = setInterval(() => { simdi.value = new Date() }, 1000); yakinYukle() })
onUnmounted(() => clearInterval(saat))

const siradaki = computed(() => siradakiDozlar(props.dozlar, props.ilaclar, simdi.value))
const siradakiGeldi = computed(() => !!siradaki.value[0] && new Date(siradaki.value[0].planlananZaman) <= simdi.value)
// Tek kronometre: normalde en yakın saati sayar; listeden ilaç seçilirse onu gösterir. Saati gelen ilaç her zaman öne geçer.
const seciliAd = ref('')
const ilacinDozu = (ad) => {
  const benim = (x) => x.ilacAd === ad
  return siradakiDozlar((props.dozlar ?? []).filter(benim), (props.ilaclar ?? []).filter(benim), simdi.value)[0]
}
const secilen = computed(() => {
  const d = seciliAd.value && !siradakiGeldi.value ? ilacinDozu(seciliAd.value) : null
  return d && d.planlananZaman !== siradaki.value[0]?.planlananZaman ? d : null
})
const gosterilen = computed(() => (secilen.value ? [secilen.value] : siradaki.value))
const hedef = computed(() => (gosterilen.value[0] ? new Date(gosterilen.value[0].planlananZaman) : null))
const kalanSn = computed(() => (hedef.value ? Math.max(0, Math.ceil((hedef.value - simdi.value) / 1000)) : 0))
const geldi = computed(() => !!hedef.value && kalanSn.value === 0)
const iki = (n) => String(n).padStart(2, '0')
const sureYaz = (s) => `${iki(Math.floor(s / 3600))}:${iki(Math.floor((s % 3600) / 60))}:${iki(s % 60)}`
const kalanGun = computed(() => Math.floor(kalanSn.value / 86400))
const sayac = computed(() => sureYaz(kalanSn.value % 86400))
function gunAdi(t) {
  const gun = gunAnahtari(t)
  const bugun = gunAnahtari(simdi.value)
  if (gun === bugun) return 'Bugün'
  return gun === gunEkle(bugun, 1) ? 'Yarın' : t.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })
}
const gunYazi = computed(() => (hedef.value ? gunAdi(hedef.value) : ''))

// Kronometrede o an gösterilmeyen ilaçlar, sıradaki saatlerine göre.
const digerleri = computed(() => {
  const gosterilenAd = new Set(gosterilen.value.map((d) => d.ilacAd))
  const adlar = new Set([...(props.dozlar ?? []), ...(props.ilaclar ?? [])].map((x) => x.ilacAd))
  return [...adlar].filter((ad) => !gosterilenAd.has(ad)).map(ilacinDozu).filter(Boolean)
    .sort((x, y) => x.planlananZaman.localeCompare(y.planlananZaman))
    .map((d) => ({ ad: d.ilacAd, gun: gunAdi(new Date(d.planlananZaman)), saat: saatYaz(d.planlananZaman) }))
})

// Halka: en son geçen doz saatinden (yoksa 24 saat öncesinden) hedefe kadar azalır.
const CEVRE = 2 * Math.PI * 52
const oran = computed(() => {
  if (!hedef.value) return 0
  const h = hedef.value.getTime()
  const gun = gunAnahtari(hedef.value)
  const onceki = [...(props.dozlar ?? []), ...gundekiDozlar(props.ilaclar, gunEkle(gun, -1)), ...gundekiDozlar(props.ilaclar, gun)]
    .map((d) => new Date(d.planlananZaman).getTime()).filter((t) => t < h && t <= simdi.value.getTime())
  const aralik = Math.max(h - (onceki.length ? Math.max(...onceki) : h - 86400000), 60000)
  return Math.min(1, (kalanSn.value * 1000) / aralik)
})

watch(siradakiGeldi, (g, once) => {
  if (!g || once) return
  seciliAd.value = ''
  dozTara()
  emit('yenile')
})

const mesgul = ref(false)
async function islem(cagri, varsayilan) {
  mesgul.value = true
  try {
    const c = await cagri()
    bildir(c?.mesaj || varsayilan)
  } catch (e) {
    bildir(e.mesaj || 'İşlem yapılamadı.', 'hata')
  } finally {
    mesgul.value = false
    emit('yenile')
  }
}

// --- Yakınlara haber (yakın listesindeki mevcut "bildirim alır" ayarı) ---
const yakinBilgi = ref(null)
const yakinAcik = ref(false)
const yakinListe = computed(() => (yakinBilgi.value?.matris ?? []).filter((k) => k.taraf === 'YAKIN'))
const haberAlan = computed(() => yakinListe.value.filter((k) => k.bildirimAlir))
const benimMi = computed(() => (yakinBilgi.value?.matris ?? []).some((k) => k.taraf === 'HASTA' && k.benMiyim))
const degistirebilir = computed(() => !!yakinBilgi.value?.benimYetkilerim?.yakinYonetir)
async function yakinYukle() {
  try { yakinBilgi.value = await yakinlar() } catch { yakinBilgi.value = null }
}
async function haberDegistir(k, deger) {
  mesgul.value = true
  try {
    await yakinGuncelle(k.kullaniciId, { bildirimAlir: deger })
    bildir(deger ? `${k.adSoyad} haber alacak.` : `${k.adSoyad} artık haber almayacak.`)
  } catch (e) {
    bildir(e.mesaj || 'Ayar değiştirilemedi.', 'hata')
  } finally {
    await yakinYukle()
    mesgul.value = false
  }
}
</script>

<template>
  <DerinKutu ikon="saat" :baslik="geldi ? 'İlaç saati geldi' : secilen ? 'Seçtiğin ilaca kalan' : 'Sonraki ilaca kalan'"
    :alt-baslik="yakinBilgi && !benimMi ? yakinBilgi.hastaAdSoyad : hedef ? `${gunYazi} ${saatYaz(gosterilen[0].planlananZaman)}` : ''">
    <p v-if="!dozlar && !ilaclar" class="py-2 text-sm">İlaç bilgisi alınamadı.</p>

    <div v-else-if="!hedef" class="py-1">
      <p class="text-sm">Planlı ilacın yok. İlacını ekle, saati gelince haber verelim.</p>
    </div>

    <template v-else>
      <div class="flex justify-center">
        <div class="relative h-48 w-44">
          <svg viewBox="0 0 120 132" class="h-full w-full" aria-hidden="true">
            <rect x="53" y="0" width="14" height="7" rx="2.5" fill="#fff" />
            <path d="M60 7v6M99 24l5-5" stroke="#fff" stroke-width="4" stroke-linecap="round" />
            <circle cx="60" cy="72" r="52" fill="rgb(70 6 20 / .3)" stroke="rgb(255 255 255 / .22)" stroke-width="7" />
            <circle cx="60" cy="72" r="52" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" transform="rotate(-90 60 72)"
              :stroke-dasharray="CEVRE" :stroke-dashoffset="geldi ? 0 : CEVRE * (1 - oran)" class="transition-[stroke-dashoffset] duration-700" />
          </svg>
          <div class="absolute inset-x-0 bottom-0 flex h-[10.4rem] flex-col items-center justify-center">
            <template v-if="geldi">
              <Ikon ad="zil" :boyut="38" class="animate-pulse" />
              <p class="mt-1 text-lg font-bold">Şimdi</p>
            </template>
            <template v-else>
              <p v-if="kalanGun" class="mb-1 text-sm font-semibold">{{ kalanGun }} gün</p>
              <p class="text-[1.7rem] font-bold leading-none tabular-nums" role="timer">{{ sayac }}</p>
              <p class="mt-1.5 text-xs text-white/90">sa : dk : sn</p>
            </template>
          </div>
        </div>
      </div>

      <ul class="mt-2 space-y-2">
        <li v-for="d in gosterilen" :key="d.dozId" class="derin-ic px-3 py-2.5">
          <div class="flex items-center gap-3">
            <Ikon ad="hap" :boyut="20" class="shrink-0" />
            <div class="min-w-0 flex-1">
              <p class="line-clamp-2 text-sm font-medium">{{ d.ilacAd }}</p>
              <p class="text-xs text-white/90">{{ gunYazi }} {{ saatYaz(d.planlananZaman) }}<template v-if="d.aclikTokluk === 'AC'"> · aç karnına</template><template v-else-if="d.aclikTokluk === 'TOK'"> · tok karnına</template></p>
            </div>
          </div>
          <div v-if="geldi && !d.plan" class="mt-2 grid grid-cols-2 gap-2">
            <button type="button" :disabled="mesgul" class="min-h-11 rounded-xl bg-white text-sm font-semibold text-[#b81b36] disabled:opacity-60" @click="islem(() => dozAlindi(d.dozId), 'Doz alındı.')">Aldım</button>
            <button type="button" :disabled="mesgul" class="min-h-11 rounded-xl border border-white/60 bg-white/15 text-sm font-semibold disabled:opacity-60" @click="islem(() => dozErtele(d.dozId, 15), 'Doz 15 dakika ertelendi.')">15 dk ertele</button>
          </div>
        </li>
      </ul>

      <button v-if="secilen" type="button" class="mt-1 min-h-11 w-full text-sm font-medium underline" @click="seciliAd = ''">En yakın ilaca dön</button>

      <template v-if="digerleri.length">
        <p class="mt-3 text-xs font-medium text-white/90">Diğer ilaçların{{ siradakiGeldi ? '' : ' · kalan süre için dokun' }}</p>
        <ul class="derin-ic mt-1.5 divide-y divide-white/15">
          <li v-for="i in digerleri" :key="i.ad">
            <button type="button" :disabled="siradakiGeldi" class="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left" @click="seciliAd = i.ad">
              <span class="line-clamp-2 min-w-0 flex-1 text-sm font-medium">{{ i.ad }}</span>
              <span class="shrink-0 text-right text-xs text-white/90">{{ i.gun }} <strong class="block text-sm tabular-nums text-white">{{ i.saat }}</strong></span>
            </button>
          </li>
        </ul>
      </template>
    </template>

    <RouterLink to="/takip?sekme=ilac&ekle=1" class="mt-3 flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/60 bg-white/15 text-sm font-semibold active:bg-white/30">
      <Ikon ad="arti" :boyut="18" /> İlaç ekle
    </RouterLink>

    <div v-if="yakinBilgi && benimMi" class="derin-ic mt-2">
      <button type="button" class="flex min-h-12 w-full items-center gap-3 px-3 text-left" :aria-expanded="yakinAcik" @click="yakinAcik = !yakinAcik">
        <Ikon ad="zil" :boyut="20" class="shrink-0" />
        <span class="min-w-0 flex-1 py-2">
          <span class="block text-sm font-medium">Yakınlarıma da haber ver</span>
          <span class="block truncate text-xs text-white/90">{{ haberAlan.length ? haberAlan.map((k) => k.adSoyad).join(', ') : 'Şu an yalnız sana bildirim gelir' }}</span>
        </span>
        <span aria-hidden="true">{{ yakinAcik ? '⌃' : '⌄' }}</span>
      </button>
      <div v-if="yakinAcik" class="border-t border-white/20 px-3 pb-3">
        <div v-for="k in yakinListe" :key="k.kullaniciId" class="flex items-center justify-between gap-2 py-1">
          <span class="min-w-0 truncate text-sm">{{ k.adSoyad }}</span>
          <Anahtar :acik="k.bildirimAlir" :etiket="`${k.adSoyad} haber alsın`" :disabled="mesgul || !degistirebilir" @degis="(v) => haberDegistir(k, v)" />
        </div>
        <p v-if="yakinListe.length" class="text-xs text-white/85">Kapatırsan bu kişiye geciken ve kaçırılan doz haberi de gitmez.</p>
        <RouterLink v-else to="/takip?sekme=yakin" class="block py-2 text-sm underline">Henüz yakının yok. Yakın ekle</RouterLink>
      </div>
    </div>
  </DerinKutu>
</template>
