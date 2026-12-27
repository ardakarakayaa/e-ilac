<script setup>
// Giriş yapmış kullanıcının profil sayfası: kimlik, takip edilen kişi, ilaçlar, yakınlar, ayarlar, çıkış.
import { computed, ref, watch } from 'vue'
import DerinKutu from './DerinKutu.vue'
import Ikon from './Ikon.vue'
import { hastaIlaclari, yakinDurum, yakinlar } from '../api/yakin'
import { tema, temaDegistir } from '../yardimci/tema'
import { yeniYilAcik, yeniYilDegistir } from '../yardimci/yeniYil'

const props = defineProps({
  kullanici: { type: Object, required: true },
  hastalar: { type: Array, default: () => [] },
  secili: { type: String, default: '' },
  yukleniyor: Boolean,
  hata: { type: String, default: '' },
})
defineEmits(['sec', 'sifre', 'cikis'])

const ROLLER = { HASTA: 'Hasta hesabı', YAKIN: 'Hasta yakını hesabı', DOKTOR: 'Doktor hesabı', ECZACI: 'Eczacı hesabı', ADMIN: 'Yönetici hesabı' }
const ILISKILER = { ES: 'Eşi', COCUK: 'Çocuğu', ANNE: 'Annesi', BABA: 'Babası', KARDES: 'Kardeşi', EBEVEYN: 'Ebeveyni', TORUN: 'Torunu', BAKICI: 'Bakıcısı', DIGER: 'Yakını' }
const HASTA_ILISKI = { KENDISI: 'Kendim', YAKIN: 'Yakınım', DOKTOR: 'Hastam', ADMIN: 'Kayıtlı hasta' }

const basHarfler = (ad = '') => {
  const p = ad.trim().split(/\s+/).filter(Boolean)
  return [p[0], p.length > 1 && p.at(-1)].filter(Boolean).map((x) => x[0].toLocaleUpperCase('tr-TR')).join('')
}
const kendim = computed(() => props.hastalar.find((h) => h.iliski === 'KENDISI'))
const seciliHasta = computed(() => props.hastalar.find((h) => h.id === props.secili) ?? null)
const secenekler = computed(() =>
  props.hastalar.length > 1 ? [...props.hastalar, { id: '', ad: 'Tüm hastalarım', tumu: true }] : props.hastalar)

const ilaclar = ref(null)
const yakinListe = ref(null)
const uyum = ref(null)
const ilacHata = ref('')
const yakinHata = ref('')
let istekNo = 0
async function detayYukle() {
  const no = ++istekNo
  ilaclar.value = yakinListe.value = uyum.value = null
  ilacHata.value = yakinHata.value = ''
  if (!props.secili) return
  const [i, y, u] = await Promise.allSettled([hastaIlaclari(), yakinlar(), yakinDurum()])
  if (no !== istekNo) return // bu arada başka kişi seçildi
  if (i.status === 'fulfilled') ilaclar.value = i.value?.ilaclar ?? []
  else ilacHata.value = i.reason?.mesaj || 'İlaçlar alınamadı.'
  if (u.status === 'fulfilled') uyum.value = u.value?.uyumYuzdesi30Gun ?? null
  if (y.status === 'fulfilled') yakinListe.value = (y.value?.matris ?? []).filter((s) => s.taraf === 'YAKIN')
  else yakinHata.value = y.reason?.mesaj || 'Yakınlar alınamadı.'
}
watch(() => props.secili, detayYukle, { immediate: true })

// Kareler ayrıntıyı hemen altta açıp kapatır; raporlar ve kuyruk sayfaya götürür. Hesap ayarları hep altta durur.
const eczaci = computed(() => props.kullanici.rol === 'ECZACI')
const acik = ref('')
const kareTikla = (k) => { if (!k.yol) acik.value = acik.value === k.kod ? '' : k.kod }
const sayi = (liste) => (liste ? String(liste.length) : '–')
const kareler = computed(() => {
  if (eczaci.value) return [{ kod: 'kuyruk', motif: 'kapsul', yol: '/ilac', ikon: 'hap', baslik: 'Ayırtma kuyruğu', alt: 'Kuyruğu aç', genis: true }]
  const kisiYok = !seciliHasta.value && 'Kişi seç'
  return [
    { kod: 'ilac', motif: 'kapsul', ikon: 'hap', deger: sayi(ilaclar.value), baslik: 'Etkin ilaçlar', alt: kisiYok || (ilaclar.value?.some(stokAz) ? '⚠ Bitmek üzere olan var' : 'Saatler ve stok') },
    { kod: 'yakin', motif: 'kisiler', ikon: 'kalp', deger: sayi(yakinListe.value), baslik: 'Yakınlar', alt: kisiYok || 'Takibe yardım edenler' },
    { kod: 'rapor', motif: 'kagitlar', yol: '/raporlar', ikon: 'grafik', deger: uyum.value == null ? '' : `%${Math.round(uyum.value)}`, baslik: 'Raporlarım', alt: uyum.value == null ? 'İndir ve incele' : '30 günlük ilaç uyumu' },
    { kod: 'kisi', motif: 'maskeli', ikon: 'kisi', baslik: 'Takip edilen kişi', alt: seciliHasta.value?.ad ?? (props.hastalar.length ? 'Tüm hastalarım' : 'Kişi yok') },
  ]
})

const stokAz = (i) => i.kalanAdet != null && i.kritikStokAdet != null && i.kalanAdet <= i.kritikStokAdet
</script>

<template>
  <div class="flex min-h-[calc(100dvh-11.5rem)] flex-col gap-4">
    <DerinKutu>
      <img src="/kapsul.png" alt="" class="pointer-events-none absolute -right-4 -top-2 w-28 opacity-60" />
      <div class="relative flex items-center gap-4">
        <div class="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-white text-xl font-bold text-[#b81b36] shadow-lg ring-4 ring-white/25" aria-hidden="true">
          {{ basHarfler(kullanici.ad) }}
        </div>
        <div class="min-w-0">
          <p class="truncate text-xl font-semibold">{{ kullanici.ad }}</p>
          <p class="text-sm text-white/90">{{ ROLLER[kullanici.rol] ?? kullanici.rol }}<template v-if="kendim?.yas != null"> · {{ kendim.yas }} yaş</template></p>
        </div>
      </div>
    </DerinKutu>

    <div class="grid grid-cols-2 gap-3">
      <component :is="k.yol ? 'RouterLink' : 'button'" v-for="k in kareler" :key="k.kod" v-bind="k.yol ? { to: k.yol } : { type: 'button', 'aria-expanded': acik === k.kod }"
        class="derin-kutu flex flex-col p-3.5 text-left transition active:scale-[0.98]"
        :class="[`motif-${k.motif}`, k.genis ? 'col-span-2 min-h-32' : 'aspect-square', !k.yol && acik === k.kod && 'derin-secili']" @click="kareTikla(k)">
        <span class="flex items-start justify-between gap-2">
          <span class="rounded-xl bg-white p-2 text-[#b81b36] shadow-md"><Ikon :ad="k.ikon" :boyut="22" /></span>
          <span v-if="k.deger" class="text-2xl font-bold leading-none">{{ k.deger }}</span>
        </span>
        <span class="mt-auto block font-semibold leading-tight">{{ k.baslik }}</span>
        <span class="mt-1 flex items-end justify-between gap-1 text-xs text-white/90"><span class="line-clamp-2 min-w-0">{{ k.alt }}</span> <span class="text-base leading-none" aria-hidden="true">{{ k.yol ? '›' : acik === k.kod ? '⌃' : '⌄' }}</span></span>
      </component>
    </div>

    <DerinKutu v-if="acik === 'ilac' && seciliHasta" ikon="hap" baslik="Etkin ilaçlar" :alt-baslik="seciliHasta.ad">
        <p v-if="ilacHata" class="text-sm">{{ ilacHata }}</p>
        <p v-else-if="!ilaclar" class="text-sm">Yükleniyor…</p>
        <p v-else-if="!ilaclar.length" class="text-sm">Etkin ilaç yok.</p>
        <ul v-else class="space-y-2">
          <li v-for="i in ilaclar" :key="i.receteKalemId" class="derin-ic px-3 py-2.5">
            <div class="flex items-baseline justify-between gap-2">
              <p class="min-w-0 truncate font-medium">{{ i.ilacAd }}</p>
              <p class="shrink-0 text-sm font-semibold">{{ (i.saatler ?? []).join(' · ') }}</p>
            </div>
            <p class="text-xs text-white/85">Günde {{ i.gunlukDozSayisi }} kez, {{ i.dozMetni }}<template v-if="i.kalanAdet != null"> · {{ i.kalanAdet }} adet kaldı</template></p>
            <p v-if="stokAz(i)" class="mt-1 text-xs font-semibold">⚠ İlaç bitmek üzere</p>
          </li>
        </ul>
    </DerinKutu>
    <DerinKutu v-else-if="acik === 'yakin' && seciliHasta" ikon="kalp" baslik="Yakınlar" :alt-baslik="seciliHasta.ad">
        <p v-if="yakinHata" class="text-sm">{{ yakinHata }}</p>
        <p v-else-if="!yakinListe" class="text-sm">Yükleniyor…</p>
        <p v-else-if="!yakinListe.length" class="text-sm">Henüz yakın eklenmemiş. Takip sayfasındaki Yakın bölümünden eklenir.</p>
        <ul v-else class="space-y-2">
          <li v-for="y in yakinListe" :key="y.kullaniciId" class="derin-ic flex items-center gap-3 px-3 py-2.5">
            <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/20 text-sm font-semibold" aria-hidden="true">{{ basHarfler(y.adSoyad) }}</span>
            <div class="min-w-0">
              <p class="truncate font-medium">{{ y.adSoyad }}<template v-if="y.benMiyim"> (sen)</template></p>
              <p class="text-xs text-white/85">{{ ILISKILER[y.iliski] ?? 'Yakını' }}<template v-if="y.bildirimAlir"> · bildirim alır</template></p>
            </div>
          </li>
        </ul>
    </DerinKutu>
    <DerinKutu v-else-if="acik === 'kisi'" ikon="kisi" baslik="Takip edilen kişi" alt-baslik="Tüm sayfalar bu kişiye göre gelir">
      <p v-if="yukleniyor" class="text-sm">Yükleniyor…</p>
      <p v-else-if="hata || !hastalar.length" class="text-sm">{{ hata || (kullanici.rol === 'DOKTOR' ? 'Kendi hasta kaydın veya reçete yazdığın hastalar burada listelenir.' : 'Takip edilen hasta yok.') }}</p>
      <ul v-else class="space-y-2">
        <li v-for="h in secenekler" :key="h.id">
          <button type="button" :aria-pressed="h.id === secili"
            class="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left transition active:scale-[0.99]"
            :class="h.id === secili ? 'rounded-[0.875rem] bg-white text-[#8a142a] shadow-lg' : 'derin-ic'"
            @click="$emit('sec', h.id)">
            <span class="min-w-0 flex-1">
              <span class="block truncate font-medium">{{ h.ad }}</span>
              <span v-if="!h.tumu" class="block text-xs opacity-85">{{ HASTA_ILISKI[h.iliski] ?? 'Hasta' }}<template v-if="h.yas != null"> · {{ h.yas }} yaş</template></span>
            </span>
            <span v-if="h.id === secili" class="shrink-0 text-sm font-semibold">✓ Seçili</span>
          </button>
        </li>
      </ul>
    </DerinKutu>
    <DerinKutu v-else-if="acik"><p class="text-sm">Ayrıntıları görmek için önce Takip edilen kişi karesinden birini seç.</p></DerinKutu>

    <DerinKutu ikon="ayar" baslik="Hesap ayarları" :alt-baslik="kullanici.ad">
      <div class="space-y-2">
        <button type="button" role="switch" :aria-checked="tema === 'koyu'" class="derin-ic flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left" @click="temaDegistir">
          <Ikon :ad="tema === 'koyu' ? 'ay' : 'gunes'" :boyut="20" class="shrink-0" />
          <span class="flex-1"><span class="block font-medium">Koyu tema</span><span class="block text-xs text-white/85">Gözü daha az yorar</span></span>
          <span class="relative h-7 w-12 shrink-0 rounded-full transition" :class="tema === 'koyu' ? 'bg-white' : 'bg-black/35'" aria-hidden="true">
            <span class="absolute left-1 top-1 h-5 w-5 rounded-full shadow transition" :class="tema === 'koyu' ? 'translate-x-5 bg-[#b81b36]' : 'bg-white'"></span>
          </span>
        </button>
        <button type="button" role="switch" :aria-checked="yeniYilAcik" class="derin-ic flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left" @click="yeniYilDegistir">
          <span class="flex-1"><span class="block font-medium">Yeni yıl süsü</span><span class="block text-xs text-white/85">Koyu temada kar tanesi, açık temada baston şeker</span></span>
          <span class="relative h-7 w-12 shrink-0 rounded-full transition" :class="yeniYilAcik ? 'bg-white' : 'bg-black/35'" aria-hidden="true">
            <span class="absolute left-1 top-1 h-5 w-5 rounded-full shadow transition" :class="yeniYilAcik ? 'translate-x-5 bg-[#b81b36]' : 'bg-white'"></span>
          </span>
        </button>
        <button type="button" class="derin-ic flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left" @click="$emit('sifre')">
          <Ikon ad="kilit" :boyut="20" class="shrink-0" />
          <span class="flex-1"><span class="block font-medium">Şifremi yenile</span><span class="block text-xs text-white/85">Kod alıp yeni şifre belirle</span></span>
          <span class="text-lg" aria-hidden="true">›</span>
        </button>
      </div>
    </DerinKutu>


    <button type="button" class="mt-auto min-h-12 w-full rounded-2xl border border-ana/40 bg-yuzey font-semibold text-ana shadow-sm active:bg-ana-acik" @click="$emit('cikis')">Çıkış yap</button>
  </div>
</template>
