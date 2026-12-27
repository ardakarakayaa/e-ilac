<script setup>
// İlaç ekleme: ad veya barkodla bul, dozu ve saatleri kullanıcı belirler (POST /api/yakin/hasta/{id}/ilaclar).
import { computed, onUnmounted, ref, watch } from 'vue'
import Ikon from './Ikon.vue'
import Buton from './Buton.vue'
import MetinAlani from './MetinAlani.vue'
import YakinHaber from './YakinHaber.vue'
import KameraTarayici from './KameraTarayici.vue'
import SaatAlani from './SaatAlani.vue'
import { barkodOku, ilacAra } from '../api/tanima'
import { ilacEkle } from '../api/yakin'
import { gunAnahtari, gunEkle } from '../yardimci/dozZamani'
import { kutuMiktari } from '../yardimci/kutu'

const props = defineProps({ hastaId: { type: [String, Number], required: true }, hastaAd: { type: String, default: '' }, kendisi: Boolean })
const emit = defineEmits(['eklendi', 'kapat'])

// --- 1. İlaç ---
const metin = ref('')
const sonuclar = ref([])
const aramaNotu = ref('')
const ilac = ref(null)
const kameraAcik = ref(false)
let bekleyen
const barkodMu = (m) => /^\d{8,14}$/.test(m)
watch(metin, (m) => {
  clearTimeout(bekleyen)
  sonuclar.value = []
  aramaNotu.value = ''
  if (m.trim().length < 2) return
  bekleyen = setTimeout(() => bul(m.trim()), 300)
})
onUnmounted(() => clearTimeout(bekleyen))
async function bul(m) {
  aramaNotu.value = 'Aranıyor…'
  try {
    let liste
    if (barkodMu(m)) {
      const y = await barkodOku(m)
      liste = y.ilac ? [y.ilac] : []
    } else liste = (await ilacAra(m.slice(0, 60).trim())).ilaclar ?? []
    if (metin.value.trim() !== m) return
    sonuclar.value = liste.filter((i) => i.aktifMi !== false)
    aramaNotu.value = sonuclar.value.length ? '' : 'İlaç bulunamadı. Adının ilk kelimesini veya barkodunu yaz.'
  } catch (e) {
    if (metin.value.trim() === m) aramaNotu.value = e.durum === 404 ? 'Bu barkodla ilaç bulunamadı.' : e.mesaj || 'Arama yapılamadı.'
  }
}
function sec(i) {
  ilac.value = i
  metin.value = ''
  const n = kutuMiktari(i.ad, i.form)
  kutuda.value = n ? String(n) : ''
  okundu.value = !!n
}
function kameraSonuc(r) {
  kameraAcik.value = false
  if (r.ilac?.barkod) sec(r.ilac)
  else if (r.adaylar?.length) sonuclar.value = r.adaylar
  else aramaNotu.value = r.mesaj || 'İlaç bulunamadı.'
}

// --- 2. Doz ---
const BIRIM = { TABLET: 'tablet', KAPSUL: 'kapsül', SURUP: 'ml', DAMLA: 'damla', KREM: 'uygulama', SPREY: 'püskürtme' }
const birim = computed(() => BIRIM[ilac.value?.form] ?? 'doz')
const miktar = ref('1')
const miktarSayi = computed(() => Number(String(miktar.value).replace(',', '.')))
function miktarDegis(yon) {
  const adim = miktarSayi.value < 1 || (yon < 0 && miktarSayi.value <= 1) ? 0.5 : 1
  miktar.value = String(Math.min(20, Math.max(0.5, (miktarSayi.value || 0) + yon * adim))).replace('.', ',')
}

// --- 3. Saatler: sayı değişince önerilir, kullanıcı her birini değiştirebilir ---
const ONERI = {
  1: ['09:00'], 2: ['09:00', '21:00'], 3: ['08:00', '14:00', '20:00'], 4: ['08:00', '12:00', '16:00', '20:00'],
  5: ['08:00', '11:00', '14:00', '17:00', '20:00'], 6: ['07:00', '10:00', '13:00', '16:00', '19:00', '22:00'],
  7: ['07:00', '09:30', '12:00', '14:30', '17:00', '19:30', '22:00'], 8: ['07:00', '09:00', '11:00', '13:00', '15:00', '17:00', '19:00', '21:00'],
}
const saatler = ref([...ONERI[1]])
const kez = computed(() => saatler.value.length)
const kezDegis = (yon) => { saatler.value = [...ONERI[Math.min(8, Math.max(1, kez.value + yon))]] }
const siraliSaatler = computed(() => [...saatler.value].sort())

// --- 4. Süre ve miktar ---
const bugun = gunAnahtari(new Date())
const gecenSaat = computed(() => {
  const s = new Date().toTimeString().slice(0, 5)
  return siraliSaatler.value.filter((x) => x && x <= s)
})
// Bugünün bir saati geçtiyse yarından başlatmayı öner; yoksa o doz hemen "kaçırıldı" olur.
const elleBaslangic = ref('')
const baslangic = computed({
  get: () => elleBaslangic.value || (gecenSaat.value.length ? gunEkle(bugun, 1) : bugun),
  // Başlangıç değişince bitiş yeniden hesaplanır (elle girilmiş bitiş de).
  set: (v) => { elleBaslangic.value = v; if (sure.value === 'elle') sure.value = 'kutu' },
})
// Toplam = kutudaki sayı × kutu adedi. Süre seçilmezse ilaç, kutu bitene kadar sürer.
const kutuda = ref('')
const okundu = ref(false)
const kutu = ref(1)
const adet = computed(() => (Number.isInteger(Number(kutuda.value)) ? Number(kutuda.value) * kutu.value : 0))
const gunluk = computed(() => miktarSayi.value * kez.value)
const yeterGun = computed(() => (adet.value > 0 && gunluk.value > 0 ? Math.floor(adet.value / gunluk.value + 1e-9) : null))
const SURELER = [{ gun: 7, etiket: '7 gün' }, { gun: 14, etiket: '14 gün' }, { gun: 30, etiket: '1 ay' }, { gun: 90, etiket: '3 ay' }]
const sure = ref('kutu') // 'kutu' | gün sayısı | 'elle'
const elleBitis = ref('')
const bitis = computed({
  get: () => {
    if (sure.value === 'elle') return elleBitis.value
    if (sure.value !== 'kutu') return gunEkle(baslangic.value, sure.value - 1)
    return yeterGun.value === null ? '' : gunEkle(baslangic.value, Math.min(366, Math.max(1, yeterGun.value)) - 1)
  },
  set: (v) => { elleBitis.value = v; sure.value = 'elle' },
})
const gunSayisi = computed(() => (bitis.value ? Math.round((new Date(bitis.value) - new Date(baslangic.value)) / 86400000) + 1 : 0))
const eksikAdet = computed(() => (adet.value > 0 ? Math.max(0, Math.ceil(gunSayisi.value * gunluk.value - adet.value - 1e-9)) : 0))
const gunYaz = (g) => new Date(`${g}T00:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })
const sayiYaz = (n) => String(Math.round(n * 100) / 100).replace('.', ',')

const ozet = computed(() => `Günde ${kez.value} kez, her seferinde ${miktar.value} ${birim.value} · ${siraliSaatler.value.join(', ')}`)
const eksik = computed(() => {
  if (!ilac.value) return 'Önce ilacını seç.'
  if (!(miktarSayi.value >= 0.01 && miktarSayi.value <= 20)) return 'Doz miktarı 0,01 ile 20 arasında olmalı.'
  if (saatler.value.some((s) => !s)) return 'Bütün saatleri doldur.'
  if (new Set(saatler.value).size !== kez.value) return 'Aynı saati iki kez yazdın.'
  if (!Number.isInteger(adet.value) || adet.value < 1 || adet.value > 10000) return `Kutuda kaç ${birim.value} olduğunu yaz.`
  if (!bitis.value) return 'Bitiş tarihini seç.'
  if (bitis.value < baslangic.value) return 'Bitiş, başlangıçtan önce olamaz.'
  return ''
})
const denendi = ref(false)
const hata = ref('')
const kaydediliyor = ref(false)
async function kaydet() {
  denendi.value = true
  hata.value = ''
  if (eksik.value || kaydediliyor.value) return
  kaydediliyor.value = true
  try {
    await ilacEkle({
      ilacId: ilac.value.ilacId,
      dozMiktari: miktarSayi.value,
      gunlukDozSayisi: kez.value,
      saatler: siraliSaatler.value,
      baslangicTarihi: baslangic.value,
      bitisTarihi: bitis.value,
      toplamAdet: adet.value,
    }, props.hastaId)
    emit('eklendi', ilac.value)
  } catch (e) {
    hata.value = e.mesaj || 'İlaç eklenemedi.'
  } finally {
    kaydediliyor.value = false
  }
}
const alan = 'w-full min-w-0 rounded-xl border border-cizgi bg-yuzey px-3 py-2.5'
const adimDugme = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-ana/60 bg-ana-acik text-xl font-semibold text-ana active:opacity-80'
</script>

<template>
  <section class="rounded-2xl bg-yuzey p-4 shadow-sm" aria-label="İlaç ekle">
    <div class="mb-3 flex items-start justify-between gap-2">
      <div class="min-w-0">
        <h2 class="font-semibold">İlaç ekle</h2>
        <p class="text-sm text-soluk">{{ kendisi ? 'Kendi takibine eklenecek' : `${hastaAd} için eklenecek` }}</p>
      </div>
      <button type="button" class="-mr-2 -mt-1 min-h-11 px-2 text-sm font-medium text-ana" @click="emit('kapat')">Kapat</button>
    </div>

    <form class="space-y-5" novalidate @submit.prevent="kaydet">
      <div>
        <p class="mb-1.5 text-sm font-medium">1. Hangi ilaç?</p>
        <div v-if="ilac" class="flex items-center gap-3 rounded-xl bg-ana-acik p-3">
          <Ikon ad="hap" class="shrink-0 text-ana" />
          <div class="min-w-0 flex-1">
            <p class="text-sm font-semibold">{{ ilac.ad }}</p>
            <p class="text-xs text-soluk">{{ [ilac.etkenMadde, ilac.barkod].filter(Boolean).join(' · ') }}</p>
          </div>
          <button type="button" class="min-h-11 shrink-0 px-1 text-sm font-medium text-ana" @click="ilac = null">Değiştir</button>
        </div>
        <template v-else>
          <div class="flex gap-2">
            <MetinAlani v-model="metin" autocomplete="off" placeholder="İlaç adı veya barkod" aria-label="İlaç adı veya barkod" />
            <button type="button" :class="adimDugme" aria-label="Kamera ile tara" @click="kameraAcik = true"><Ikon ad="kamera" :boyut="20" /></button>
          </div>
          <KameraTarayici v-if="kameraAcik" @sonuc="kameraSonuc" @hata="(m) => aramaNotu = m" @kapat="kameraAcik = false" />
          <ul v-if="sonuclar.length" class="mt-2 max-h-72 divide-y divide-cizgi overflow-y-auto rounded-xl border border-cizgi" aria-label="Bulunan ilaçlar">
            <li v-for="i in sonuclar" :key="i.ilacId">
              <button type="button" class="min-h-12 w-full px-3 py-2 text-left active:bg-ana-acik" @click="sec(i)">
                <span class="block text-sm font-medium">{{ i.ad }}</span>
                <span class="block text-xs text-soluk">{{ i.barkod }}</span>
              </button>
            </li>
          </ul>
          <p v-if="aramaNotu" class="mt-2 text-xs text-soluk" role="status">{{ aramaNotu }}</p>
        </template>
      </div>

      <div class="space-y-3">
        <p class="text-sm font-medium">2. Dozun</p>
        <div class="flex items-center justify-between gap-2">
          <span class="text-sm text-soluk">Bir seferde</span>
          <div class="flex items-center gap-2">
            <button type="button" :class="adimDugme" aria-label="Dozu azalt" @click="miktarDegis(-1)">−</button>
            <input v-model="miktar" inputmode="decimal" aria-label="Bir seferde alınan miktar" class="h-11 w-14 rounded-xl border border-cizgi bg-yuzey text-center font-semibold" />
            <button type="button" :class="adimDugme" aria-label="Dozu artır" @click="miktarDegis(1)">+</button>
            <span class="w-16 truncate text-sm">{{ birim }}</span>
          </div>
        </div>
        <div class="flex items-center justify-between gap-2">
          <span class="text-sm text-soluk">Günde</span>
          <div class="flex items-center gap-2">
            <button type="button" :class="adimDugme" :disabled="kez === 1" aria-label="Günlük sayıyı azalt" @click="kezDegis(-1)">−</button>
            <span class="w-14 text-center font-semibold" aria-live="polite">{{ kez }}</span>
            <button type="button" :class="adimDugme" :disabled="kez === 8" aria-label="Günlük sayıyı artır" @click="kezDegis(1)">+</button>
            <span class="w-16 text-sm">kez</span>
          </div>
        </div>
      </div>

      <div>
        <p class="mb-1.5 text-sm font-medium">3. Saatleri</p>
        <div class="grid grid-cols-2 gap-2">
          <label v-for="(s, i) in saatler" :key="i" class="text-xs text-soluk">{{ i + 1 }}. doz
            <SaatAlani v-model="saatler[i]" :etiket="`${i + 1}. doz saati`" />
          </label>
        </div>
      </div>

      <div class="space-y-3">
        <p class="text-sm font-medium">4. Kutun</p>
        <div class="flex items-center justify-between gap-2">
          <span class="text-sm text-soluk">Kutuda</span>
          <div class="flex items-center gap-2">
            <input v-model="kutuda" inputmode="numeric" placeholder="Örn. 20" :aria-label="`Kutudaki ${birim} sayısı`" class="h-11 w-28 rounded-xl border border-cizgi bg-yuzey text-center font-semibold" @input="okundu = false" />
            <span class="w-16 truncate text-sm">{{ birim }}</span>
          </div>
        </div>
        <div class="flex items-center justify-between gap-2">
          <span class="text-sm text-soluk">Kaç kutun var?</span>
          <div class="flex items-center gap-2">
            <button type="button" :class="adimDugme" :disabled="kutu === 1" aria-label="Kutu sayısını azalt" @click="kutu--">−</button>
            <span class="w-14 text-center font-semibold" aria-live="polite">{{ kutu }}</span>
            <button type="button" :class="adimDugme" :disabled="kutu === 20" aria-label="Kutu sayısını artır" @click="kutu++">+</button>
            <span class="w-16 text-sm">kutu</span>
          </div>
        </div>
        <p v-if="okundu" class="text-xs text-soluk">Kutudaki sayı ilacın adından okundu. Kutundan kontrol et; kutu açıldıysa kalan sayıyı yaz.</p>
        <p v-else-if="ilac && !kutuda" class="text-xs text-uyari">Kutudaki sayı ilacın adında yazmıyor. Kutuya bakıp yaz.</p>
        <p v-if="yeterGun !== null" class="rounded-xl bg-ana-acik px-3 py-2.5 text-sm" role="status">
          <strong>{{ adet }} {{ birim }}</strong>, günde {{ sayiYaz(gunluk) }} {{ birim }} ile
          <strong>{{ yeterGun ? `${yeterGun} gün yeter` : 'bir güne yetmiyor' }}</strong>.
        </p>
      </div>

      <div class="space-y-2">
        <p class="text-sm font-medium">5. Ne kadar süre?</p>
        <button type="button" class="min-h-11 w-full rounded-xl border text-sm" :aria-pressed="sure === 'kutu'"
          :class="sure === 'kutu' ? 'border-ana bg-ana font-semibold text-white' : 'border-cizgi'" @click="sure = 'kutu'">Kutu bitene kadar{{ yeterGun ? ` (${Math.min(366, yeterGun)} gün)` : '' }}</button>
        <div class="grid grid-cols-4 gap-1.5">
          <button v-for="s in SURELER" :key="s.gun" type="button" class="min-h-11 rounded-xl border text-sm" :aria-pressed="sure === s.gun"
            :class="sure === s.gun ? 'border-ana bg-ana font-semibold text-white' : 'border-cizgi'" @click="sure = s.gun">{{ s.etiket }}</button>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <label class="min-w-0 text-xs text-soluk">Başlangıç<input v-model="baslangic" type="date" :min="bugun" :class="alan" class="mt-0.5 text-metin" /></label>
          <label class="min-w-0 text-xs text-soluk">Bitiş<input v-model="bitis" type="date" :min="baslangic" :class="alan" class="mt-0.5 text-metin" /></label>
        </div>
        <p v-if="gecenSaat.length && baslangic === bugun" class="text-xs text-uyari">Bugünün {{ gecenSaat.join(', ') }} dozu geçti; bugün başlatırsan "kaçırıldı" görünür.</p>
        <p v-else-if="gecenSaat.length && !elleBaslangic" class="text-xs text-soluk">Bugünün {{ gecenSaat.join(', ') }} saati geçtiği için yarından başlıyor.</p>
        <p v-if="sure === 'kutu'" class="text-xs text-soluk">{{ yeterGun === null ? 'Kutudaki sayıyı yazınca bitiş tarihi kendiliğinden dolar.' : 'Bitiş, başlangıca ve dozuna göre otomatik hesaplandı.' }}</p>
        <p v-if="eksikAdet" class="text-xs text-uyari">{{ gunSayisi }} gün için {{ sayiYaz(gunSayisi * gunluk) }} {{ birim }} gerekir, {{ eksikAdet }} {{ birim }} eksik kalır.</p>
      </div>

      <YakinHaber :key="hastaId" :hasta-id="hastaId" :kendisi="kendisi" />

      <div v-if="ilac" class="rounded-xl bg-zemin p-3 text-sm">
        <p class="font-medium">{{ ilac.ad }}</p>
        <p class="text-soluk">{{ ozet }}</p>
        <p v-if="bitis" class="text-soluk">{{ gunYaz(baslangic) }} – {{ gunYaz(bitis) }} · {{ gunSayisi }} gün</p>
        <p class="mt-1 text-xs text-soluk">Dozunu doktorunun veya eczacının söylediği gibi gir. Yanlış kaydı sonra listeden silebilirsin.</p>
      </div>
      <p v-if="hata || (denendi && eksik)" class="rounded-xl bg-hata-acik px-3 py-2 text-sm text-hata" role="alert">{{ hata || eksik }}</p>
      <Buton type="submit" tam-genislik class="min-h-12" :disabled="kaydediliyor">{{ kaydediliyor ? 'Kaydediliyor…' : 'İlacı ekle' }}</Buton>
    </form>
  </section>
</template>
