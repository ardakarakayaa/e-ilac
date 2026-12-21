<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import Kart from '../components/Kart.vue'
import Rozet from '../components/Rozet.vue'
import Ikon from '../components/Ikon.vue'
import SekmeGrubu from '../components/SekmeGrubu.vue'
import BosDurum from '../components/BosDurum.vue'
import Buton from '../components/Buton.vue'
import AyTakvimi from '../components/AyTakvimi.vue'
import { randevulariGetir } from '../api/randevu'
import { dozlar, asilar, tarihYaz } from '../veri/ornek'

const sekme = ref('randevu')
const sekmeler = [
  { deger: 'randevu', etiket: 'Randevu' },
  { deger: 'doz', etiket: 'İlaç Dozu' },
  { deger: 'asi', etiket: 'Aşı' },
]

const randevu = ref({ kaynak: 'yukleniyor', liste: [] })
onMounted(async () => { randevu.value = await randevulariGetir() })

const bugun = new Date()
const seciliGun = ref(
  `${bugun.getFullYear()}-${String(bugun.getMonth() + 1).padStart(2, '0')}-${String(bugun.getDate()).padStart(2, '0')}`)

const saatYaz = (t) => new Date(t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })

// Her sekme aynı satır yapısına çevrilir; tarih alanı takvim için kullanılır.
const satirlar = computed(() => {
  if (sekme.value === 'randevu')
    return randevu.value.liste.map((r) => ({
      id: r.id, ikon: 'doktor', baslik: r.doktor ?? 'Doktor bilgisi yok',
      alt: [r.saatVar ? saatYaz(r.tarih) : 'Kontrol', r.brans, r.kurum].filter(Boolean).join(' · '),
      ek: [r.hasta, r.receteNo && `Reçete ${r.receteNo}`, r.not].filter(Boolean).join(' · '),
      tarih: r.tarih, durum: r.durum }))
  if (sekme.value === 'doz')
    return dozlar.map((d) => ({ id: d.DozId, ikon: 'hap', baslik: d.IlacAd,
      alt: tarihYaz(d.PlanlananZaman, true), tarih: d.PlanlananZaman, durum: d.Durum }))
  return asilar.map((a) => ({ id: a.AsiKaydiId, ikon: 'asi', baslik: `${a.Ad} (${a.DozSirasi}. doz)`,
    alt: 'Çocuk aşı takvimi', tarih: a.PlanlananTarih, durum: a.Durum }))
})

const takvimli = computed(() => sekme.value !== 'doz')
const seciliGunSatirlari = computed(() =>
  satirlar.value.filter((s) => s.tarih.slice(0, 10) === seciliGun.value)
    .sort((a, b) => a.tarih.localeCompare(b.tarih)))
const gosterilen = computed(() => (takvimli.value ? seciliGunSatirlari.value : satirlar.value))

const seciliGunYazi = computed(() =>
  new Date(seciliGun.value + 'T00:00').toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' }))

// Seçili günde kayıt yoksa o sekmedeki en yakın kayıtlı güne atla
const enYakinaGit = () => {
  if (!takvimli.value || seciliGunSatirlari.value.length) return
  const tarihler = satirlar.value.map((s) => s.tarih.slice(0, 10)).sort()
  seciliGun.value = tarihler.find((t) => t >= seciliGun.value) ?? tarihler.at(-1) ?? seciliGun.value
}
watch(sekme, enYakinaGit)
watch(() => randevu.value.kaynak, enYakinaGit)

// Randevu almak uygulamada yok; hasta MHRS'ye yönlendirilir.
const mhrsAc = () => window.open('https://www.mhrs.gov.tr', '_blank')

const altNot = computed(() => {
  if (sekme.value !== 'randevu') return 'Şimdilik örnek veri gösteriliyor.'
  if (randevu.value.kaynak === 'sunucu') return 'Randevular sunucudan geliyor.'
  if (randevu.value.kaynak === 'ornek') return `Örnek veri gösteriliyor (${randevu.value.neden}).`
  return 'Yükleniyor…'
})
</script>

<template>
  <SekmeGrubu v-model="sekme" :sekmeler="sekmeler" />

  <Kart v-if="takvimli">
    <AyTakvimi :key="sekme + randevu.kaynak" v-model="seciliGun" :kayitlar="satirlar" />
  </Kart>

  <Kart :baslik="takvimli ? seciliGunYazi : 'Doz planı'">
    <ul v-if="gosterilen.length" class="divide-y divide-gray-100">
      <li v-for="s in gosterilen" :key="s.id" class="flex items-center gap-3 py-3">
        <div class="rounded-xl bg-ana-acik p-2 text-ana"><Ikon :ad="s.ikon" :boyut="20" /></div>
        <div class="min-w-0 flex-1">
          <p class="truncate font-medium">{{ s.baslik }}</p>
          <p class="text-sm text-soluk">{{ s.alt }}</p>
          <p v-if="s.ek" class="text-xs text-soluk">{{ s.ek }}</p>
        </div>
        <Rozet :durum="s.durum" />
      </li>
    </ul>
    <BosDurum v-else :mesaj="sekme === 'asi' ? 'Bu gün için planlı aşı yok.' : 'Bu gün için randevu yok.'" />
  </Kart>

  <Buton v-if="sekme === 'randevu'" tur="ikincil" tam-genislik @click="mhrsAc">MHRS'den randevu al</Buton>

  <p class="text-center text-xs text-soluk">{{ altNot }}</p>
</template>
