<script setup>
// Karşılanamayan talep haritası: ilçe bazında daire (yarıçap karşılanmayan talep sayısına göre).
// Konum, servisin verdiği merkezEnlem/merkezBoylam'dır (ilçedeki eczanelerin ortalaması); eczanesi olmayan ilçe haritada yoktur.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

const props = defineProps({
  talepler: { type: Array, required: true }, // GET /talep-haritasi satırları
})

const kap = ref(null)
let harita = null
let katman = null

// Satırlar il+ilçe bazında toplanır
const ilceler = computed(() => {
  const gruplar = new Map()
  for (const t of props.talepler) {
    const anahtar = `${t.il}|${t.ilce}`
    const g = gruplar.get(anahtar) ?? { il: t.il, ilce: t.ilce, sayi: 0, ilaclar: [], enlem: t.merkezEnlem, boylam: t.merkezBoylam }
    g.sayi += t.karsilanmayanSayisi
    g.ilaclar.push({ ad: t.ilacAd, sayi: t.karsilanmayanSayisi })
    gruplar.set(anahtar, g)
  }
  return [...gruplar.values()]
})
const konumlu = computed(() => ilceler.value.filter((g) => Number.isFinite(g.enlem) && Number.isFinite(g.boylam)))
const konumsuz = computed(() => ilceler.value.length - konumlu.value.length)

function pencere(g) {
  const kutu = document.createElement('div')
  kutu.className = 'space-y-1 text-sm'
  const baslik = document.createElement('p')
  baslik.className = 'font-semibold'
  baslik.textContent = `${g.ilce}, ${g.il}`
  kutu.append(baslik)
  const ozet = document.createElement('p')
  ozet.className = 'text-soluk'
  ozet.textContent = `${g.sayi} karşılanamayan talep`
  kutu.append(ozet)
  for (const i of [...g.ilaclar].sort((a, b) => b.sayi - a.sayi).slice(0, 5)) {
    const p = document.createElement('p')
    p.textContent = `${i.ad}: ${i.sayi}`
    kutu.append(p)
  }
  return kutu
}

function ciz() {
  katman.clearLayers()
  const enCok = Math.max(1, ...konumlu.value.map((g) => g.sayi))
  const noktalar = []
  for (const g of konumlu.value) {
    const nokta = [g.enlem, g.boylam]
    noktalar.push(nokta)
    L.circleMarker(nokta, {
      radius: 8 + 22 * Math.sqrt(g.sayi / enCok),
      color: '#dc2626',
      weight: 2,
      fillColor: '#dc2626',
      fillOpacity: 0.35,
    })
      .bindPopup(() => pencere(g))
      .bindTooltip(`${g.ilce}: ${g.sayi}`)
      .addTo(katman)
  }
  if (noktalar.length === 1) harita.setView(noktalar[0], 10)
  else if (noktalar.length > 1) harita.fitBounds(noktalar, { padding: [40, 40] })
}

onMounted(() => {
  harita = L.map(kap.value, { scrollWheelZoom: false }).setView([39, 35], 6)
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> katkıda bulunanlar',
  }).addTo(harita)
  katman = L.layerGroup().addTo(harita)
  ciz()
  setTimeout(() => harita?.invalidateSize(), 0)
})
watch(() => props.talepler, () => harita && ciz())
onBeforeUnmount(() => {
  harita?.remove()
  harita = null
})
</script>

<template>
  <div>
    <div ref="kap" class="z-0 h-72 w-full overflow-hidden rounded-xl border border-gray-200" />
    <p class="mt-2 text-xs text-soluk">Daire büyüklüğü ilçedeki karşılanamayan talep sayısıdır.</p>
    <p v-if="konumsuz" class="mt-1 text-xs text-soluk">{{ konumsuz }} ilçede eczane konumu olmadığı için haritada yok; tabloda görünür.</p>
  </div>
</template>
