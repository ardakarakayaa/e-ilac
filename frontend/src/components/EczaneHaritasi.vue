<script setup>
// Eczane haritası: Leaflet + OpenStreetMap (anahtarsız). Stoklu eczaneler yeşil, stoksuzlar kırmızı;
// nöbetçi eczanenin çevresi turuncu. İşaretçiye tıklayınca ad, adet, güven skoru ve "Ayırt" butonu açılır.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

const props = defineProps({
  eczaneler: { type: Array, required: true }, // stok yanıtındaki eczaneler (enlem/boylam opsiyonel)
})
const emit = defineEmits(['ayirt'])

const STOKLU = '#16a34a'
const STOKSUZ = '#dc2626'
const NOBETCI = '#d97706'

const kap = ref(null)
let harita = null
let katman = null

const konumlu = computed(() => props.eczaneler.filter((e) => Number.isFinite(e.enlem) && Number.isFinite(e.boylam)))
const konumsuzSayisi = computed(() => props.eczaneler.length - konumlu.value.length)

function satir(metin, sinif) {
  const p = document.createElement('p')
  p.className = sinif
  p.textContent = metin
  return p
}

// Açılır pencere DOM ile kurulur (eczane adı metin olarak yazılır, HTML olarak yorumlanmaz)
function pencere(e) {
  const kutu = document.createElement('div')
  kutu.className = 'min-w-40 space-y-1 text-sm'
  kutu.append(satir(e.ad, 'font-semibold'))
  kutu.append(satir(`${e.ilce} · ${e.adet > 0 ? `${e.adet} adet` : 'stok yok'}`, 'text-soluk'))
  if (e.guvenSkoru != null) kutu.append(satir(`Güven skoru: ${e.guvenSkoru}`, ''))
  if (e.mesafeKm != null) kutu.append(satir(`${e.mesafeKm} km`, ''))
  if (e.nobetciMi) {
    const rozet = satir('Nöbetçi', 'inline-block rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-uyari')
    kutu.append(rozet)
  }
  if (e.adet > 0) {
    const dugme = document.createElement('button')
    dugme.type = 'button'
    dugme.textContent = 'Ayırt'
    dugme.className = 'mt-1 block rounded-xl bg-ana px-4 py-1.5 text-sm font-medium text-white'
    dugme.addEventListener('click', () => emit('ayirt', e.eczaneKodu))
    kutu.append(dugme)
  }
  return kutu
}

function isaretciler() {
  katman.clearLayers()
  const noktalar = []
  for (const e of konumlu.value) {
    const nokta = [e.enlem, e.boylam]
    noktalar.push(nokta)
    L.circleMarker(nokta, {
      radius: 11,
      color: e.nobetciMi ? NOBETCI : '#ffffff',
      weight: e.nobetciMi ? 4 : 2,
      fillColor: e.adet > 0 ? STOKLU : STOKSUZ,
      fillOpacity: 0.9,
    })
      .bindPopup(() => pencere(e))
      .bindTooltip(e.ad)
      .addTo(katman)
  }
  if (noktalar.length === 1) harita.setView(noktalar[0], 13)
  else if (noktalar.length > 1) harita.fitBounds(noktalar, { padding: [30, 30] })
}

onMounted(() => {
  harita = L.map(kap.value, { scrollWheelZoom: false }).setView([39, 35], 6)
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> katkıda bulunanlar',
  }).addTo(harita)
  katman = L.layerGroup().addTo(harita)
  isaretciler()
  // Sekme açılırken boyut oturduktan sonra döşemeler doğru çizilsin
  setTimeout(() => harita?.invalidateSize(), 0)
})

watch(() => props.eczaneler, () => harita && isaretciler())

onBeforeUnmount(() => {
  harita?.remove()
  harita = null
})
</script>

<template>
  <div>
    <div ref="kap" class="z-0 h-80 w-full overflow-hidden rounded-xl border border-gray-200" />
    <div class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-soluk">
      <span class="flex items-center gap-1"><i class="inline-block h-3 w-3 rounded-full bg-basari" /> Stokta</span>
      <span class="flex items-center gap-1"><i class="inline-block h-3 w-3 rounded-full bg-hata" /> Stok yok</span>
      <span class="flex items-center gap-1"><i class="inline-block h-3 w-3 rounded-full border-2 border-uyari bg-white" /> Nöbetçi</span>
    </div>
    <p v-if="konumsuzSayisi" class="mt-1 text-xs text-soluk">{{ konumsuzSayisi }} eczanenin konumu kayıtlı değil; listede görünür.</p>
  </div>
</template>
