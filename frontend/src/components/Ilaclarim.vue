<script setup>
// Takip > İlaçlarım: kişinin kendi (veya yetkili olduğu yakınının) ilaçları ve ilaç ekleme.
import { computed, onMounted, ref, watch } from 'vue'
import DerinKutu from './DerinKutu.vue'
import Ikon from './Ikon.vue'
import BosDurum from './BosDurum.vue'
import IlacEkleFormu from './IlacEkleFormu.vue'
import { hastaIlaclari, ilacKaldir, yakinHastalarim } from '../api/yakin'
import { aktifKullanici, erisilenHastalar, hastaSec } from '../api/istemci'
import { bildir } from '../yardimci/anlik'
import { tarihYaz } from '../veri/ornek'

const props = defineProps({ baslangicHasta: { type: String, default: '' }, formAcik: Boolean })
const emit = defineEmits(['degisti'])

const kisiler = ref(null)
const kisiId = ref('')
const ilaclar = ref(null)
const hata = ref('')
const ekle = ref(props.formAcik)
const silinen = ref('')
const kisi = computed(() => (kisiler.value ?? []).find((k) => String(k.hastaId) === kisiId.value))
const ekleyebilir = computed(() => !!kisi.value?.benimYetkilerim?.ilacEkler)
const ad = (k) => (k.taraf === 'HASTA' ? 'Kendim' : k.adSoyad)

async function kisileriYukle() {
  hata.value = ''
  try {
    let liste = ((await yakinHastalarim()).hastalar ?? []).filter((k) => ['HASTA', 'YAKIN', 'ADMIN'].includes(k.taraf))
    if (!liste.length && ['ADMIN', 'DOKTOR'].includes(aktifKullanici()?.rol)) {
      liste = (await erisilenHastalar()).map((h) => ({
        hastaId: h.id,
        adSoyad: h.ad,
        taraf: h.iliski === 'KENDISI' ? 'HASTA' : (h.iliski || 'ADMIN'),
        benimYetkilerim: { ilacEkler: true },
      }))
    }
    kisiler.value = liste.sort((a, b) => (b.taraf === 'HASTA') - (a.taraf === 'HASTA'))
    const secili = liste.find((k) => String(k.hastaId) === props.baslangicHasta) ?? liste[0]
    kisiId.value = secili ? String(secili.hastaId) : ''
    if (kisiId.value) hastaSec(kisiId.value)
  } catch (e) {
    kisiler.value = []
    hata.value = e.mesaj || 'İlaç bilgisi alınamadı.'
  }
}
async function ilaclariYukle() {
  const id = kisiId.value
  ilaclar.value = null
  hata.value = ''
  if (!id) return
  try {
    const y = await hastaIlaclari(id)
    if (kisiId.value === id) ilaclar.value = y.ilaclar ?? []
  } catch (e) {
    if (kisiId.value === id) hata.value = e.mesaj || 'İlaçlar alınamadı.'
  }
}
function kisiSec(id) {
  kisiId.value = String(id)
  hastaSec(kisiId.value)
}
onMounted(kisileriYukle)
watch(kisiId, ilaclariYukle)

async function eklendi(ilac) {
  ekle.value = false
  bildir(`${ilac.ad} eklendi.`)
  await ilaclariYukle()
  emit('degisti')
}
async function sil(i) {
  if (!ekleyebilir.value || silinen.value) return
  if (!window.confirm(`${i.ilacAd} listeden kaldırılsın mı? Bekleyen dozları iptal edilir.`)) return
  silinen.value = String(i.receteKalemId)
  try {
    const c = await ilacKaldir(i.receteKalemId, kisiId.value)
    bildir(c.mesaj || `${i.ilacAd} kaldırıldı.`)
    await ilaclariYukle()
    emit('degisti')
  } catch (e) {
    bildir(e.mesaj || 'İlaç kaldırılamadı.', 'hata')
  } finally {
    silinen.value = ''
  }
}
</script>

<template>
  <div class="space-y-4">
    <p v-if="kisiler === null" class="text-sm text-soluk">Kişiler yükleniyor…</p>
    <div v-else-if="(kisiler?.length ?? 0) > 1" role="group" aria-label="Kimin ilaçları">
      <p class="mb-1.5 text-sm text-soluk">Kimin ilaçları?</p>
      <div class="flex flex-wrap gap-2">
        <button v-for="k in kisiler" :key="k.hastaId" type="button" :aria-pressed="String(k.hastaId) === kisiId"
          class="min-h-11 rounded-xl px-4 text-sm font-medium" :class="String(k.hastaId) === kisiId ? 'bg-ana text-white' : 'bg-yuzey shadow-sm'"
          @click="kisiSec(k.hastaId)">{{ ad(k) }}</button>
      </div>
    </div>

    <IlacEkleFormu v-if="ekle && ekleyebilir" :key="kisiId" :hasta-id="kisiId" :hasta-ad="kisi.adSoyad" :kendisi="kisi.taraf === 'HASTA'"
      @eklendi="eklendi" @kapat="ekle = false" />
    <button v-else-if="ekleyebilir" type="button" class="derin-kutu flex w-full items-center gap-3 p-4 text-left active:scale-[0.99]" @click="ekle = true">
      <span class="rounded-xl bg-white p-2 text-[#b81b36] shadow-md"><Ikon ad="arti" /></span>
      <span class="min-w-0 flex-1"><span class="block font-semibold">İlaç ekle</span><span class="block text-sm text-white/90">Adıyla veya barkoduyla bul, saatini sen seç</span></span>
      <span aria-hidden="true">›</span>
    </button>

    <div v-if="hata" class="flex items-center justify-between gap-2 rounded-xl bg-hata-acik px-4 py-2 text-sm text-hata" role="alert">
      <span>{{ hata }}</span>
      <button type="button" class="min-h-11 shrink-0 font-semibold underline" @click="kisiId ? ilaclariYukle() : kisileriYukle()">Tekrar dene</button>
    </div>
    <DerinKutu v-if="ilaclar" ikon="hap" :baslik="kisi?.taraf === 'HASTA' ? 'İlaçlarım' : `${kisi?.adSoyad} · ilaçlar`" :alt-baslik="ilaclar.length ? `${ilaclar.length} etkin ilaç` : ''">
      <ul v-if="ilaclar.length" class="space-y-2">
        <li v-for="i in ilaclar" :key="i.receteKalemId" class="derin-ic px-3 py-3">
          <p class="text-sm font-semibold">{{ i.ilacAd }}</p>
          <p class="mt-0.5 text-sm text-white/90">Günde {{ i.gunlukDozSayisi }} kez, {{ i.dozMetni }}</p>
          <div class="mt-2 flex flex-wrap gap-1.5">
            <span v-for="s in i.saatler" :key="s" class="rounded-lg bg-white px-2 py-0.5 text-sm font-semibold tabular-nums text-[#b81b36]">{{ s }}</span>
          </div>
          <p class="mt-2 text-xs text-white/85">{{ i.kalanAdet }} adet kaldı · bitiş {{ tarihYaz(i.bitisTarihi) }}<template v-if="i.kalanAdet <= i.kritikStokAdet"> · ⚠ bitmek üzere</template></p>
          <p v-if="i.ekleyen?.adSoyad" class="text-xs text-white/85">Ekleyen: {{ i.ekleyen.adSoyad }}</p>
          <button v-if="ekleyebilir" type="button" class="mt-2 min-h-11 text-sm font-semibold underline" :disabled="!!silinen" @click="sil(i)">
            {{ silinen === String(i.receteKalemId) ? 'Kaldırılıyor…' : 'Listeden kaldır' }}
          </button>
        </li>
      </ul>
      <p v-else class="text-sm">Henüz ilaç yok.</p>
    </DerinKutu>
    <p v-else-if="kisiler === null || (kisiId && !hata)" class="text-center text-sm text-soluk">Yükleniyor…</p>
    <BosDurum v-else-if="!hata" ikon="hap" mesaj="Bu hesapta ilaç takibi yok." />
  </div>
</template>
