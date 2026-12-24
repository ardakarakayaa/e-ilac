<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import Kart from '../components/Kart.vue'
import Rozet from '../components/Rozet.vue'
import Ikon from '../components/Ikon.vue'
import SekmeGrubu from '../components/SekmeGrubu.vue'
import BosDurum from '../components/BosDurum.vue'
import Buton from '../components/Buton.vue'
import AyTakvimi from '../components/AyTakvimi.vue'
import RandevuFormu from '../components/RandevuFormu.vue'
import { randevulariGetir, randevuIptal, MHRS_ADRES } from '../api/randevu'
import { asiTakviminiGetir, asiUygulandi } from '../api/asi'
import { bugunkuDozlar, dozAlindi, dozErtele } from '../api/doz'
import { hastaIdBul } from '../api/istemci'
import { tarihYaz } from '../veri/ornek'

const sekme = ref('randevu')
const sekmeler = [
  { deger: 'randevu', etiket: 'Randevu' },
  { deger: 'doz', etiket: 'İlaç Dozu' },
  { deger: 'asi', etiket: 'Aşı' },
]

const bos = { kaynak: 'yukleniyor', liste: [] }
const randevu = ref(bos)
const asi = ref(bos)
const doz = ref(bos)
const yenile = async () => {
  ;[randevu.value, asi.value, doz.value] = await Promise.all([randevulariGetir(), asiTakviminiGetir(), bugunkuDozlar()])
}
onMounted(yenile)

const gunAnahtari = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const seciliGun = ref(gunAnahtari(new Date()))
const saatYaz = (t) => new Date(t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })

// Her sekme aynı satır yapısına çevrilir; tarih alanı takvim için kullanılır.
const satirlar = computed(() => {
  if (sekme.value === 'randevu')
    return randevu.value.liste.map((r) => ({
      id: r.id, ikon: 'doktor', baslik: r.doktor ?? r.brans ?? 'Randevu',
      alt: [r.saat ? r.saat.slice(0, 5) : 'Kontrol (gün)', r.brans, r.kurum].filter(Boolean).join(' · '),
      ek: [r.hasta, r.receteNo && `Reçete ${r.receteNo}`, r.not].filter(Boolean).join(' · '),
      tarih: r.tarih, durum: r.durum, kayit: r }))
  if (sekme.value === 'doz')
    return doz.value.liste.map((d) => ({
      id: d.dozId, ikon: 'hap', baslik: d.ilacAd,
      alt: [saatYaz(d.planlananZaman), d.dozMiktari && `${d.dozMiktari} adet`, d.aclikTokluk && d.aclikTokluk.toLowerCase()].filter(Boolean).join(' · '),
      tarih: d.planlananZaman, durum: d.durum, kayit: d }))
  return asi.value.liste.map((a) => ({
    id: a.asiKaydiId, ikon: 'asi', baslik: `${a.asiAd}${a.dozEtiketi ? ` (${a.dozEtiketi})` : ''}`,
    alt: a.uygulananTarih ? `Yapıldı: ${tarihYaz(a.uygulananTarih)}` : 'Çocuk aşı takvimi',
    tarih: a.planlananTarih, durum: a.takipDurumu, kayit: a }))
})

const takvimli = computed(() => sekme.value !== 'doz')
const seciliGunSatirlari = computed(() =>
  satirlar.value.filter((s) => s.tarih.slice(0, 10) === seciliGun.value)
    .sort((a, b) => a.tarih.localeCompare(b.tarih)))
const gosterilen = computed(() => (takvimli.value ? seciliGunSatirlari.value : satirlar.value))
const aktifVeri = computed(() => ({ randevu: randevu.value, doz: doz.value, asi: asi.value })[sekme.value])

const seciliGunYazi = computed(() =>
  new Date(seciliGun.value + 'T00:00').toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' }))

// Seçili günde kayıt yoksa o sekmedeki en yakın kayıtlı güne atla
const enYakinaGit = () => {
  if (!takvimli.value || seciliGunSatirlari.value.length) return
  const tarihler = satirlar.value.map((s) => s.tarih.slice(0, 10)).sort()
  seciliGun.value = tarihler.find((t) => t >= seciliGun.value) ?? tarihler.at(-1) ?? seciliGun.value
}
watch(sekme, enYakinaGit)
watch(() => aktifVeri.value.kaynak, enYakinaGit)

// --- Randevu kaydet / iptal ---
const formAcik = ref(false)
const bildirim = ref('')
const mhrsAc = () => window.open(randevu.value.mhrsUrl ?? MHRS_ADRES, '_blank')

async function kaydedildi(r) {
  formAcik.value = false
  bildirim.value = 'Randevu kaydedildi.'
  randevu.value = await randevulariGetir()
  seciliGun.value = r.tarih.slice(0, 10)
}
async function iptalEt(r) {
  if (!confirm(`${tarihYaz(r.tarih, true)} tarihli randevuyu iptal etmek istiyor musun?`)) return
  try {
    await randevuIptal(r.randevuId)
    bildirim.value = 'Randevu iptal edildi.'
    randevu.value = await randevulariGetir()
  } catch {
    bildirim.value = 'Randevu iptal edilemedi.'
  }
}

// --- Doz: "Aldım" ---
async function aldim(d) {
  try {
    const c = await dozAlindi(d.dozId)
    bildirim.value = c.mesaj ?? 'Doz alındı olarak işaretlendi.'
    doz.value = await bugunkuDozlar()
  } catch (e) {
    bildirim.value = e.mesaj || 'Doz işaretlenemedi.'
  }
}
async function ertele(d) {
  try {
    const c = await dozErtele(d.dozId, 15)
    bildirim.value = c.mesaj ?? 'Doz 15 dakika ertelendi.'
    doz.value = await bugunkuDozlar()
  } catch (e) {
    bildirim.value = e.mesaj || 'Doz ertelenemedi.'
  }
}
async function asiYapildi(a) {
  try {
    const id = asi.value.hasta?.hastaId ?? await hastaIdBul()
    const bugun = new Date().toISOString().slice(0, 10)
    await asiUygulandi(id, a.asiKaydiId, bugun)
    bildirim.value = 'Aşı uygulandı olarak işaretlendi.'
    asi.value = await asiTakviminiGetir()
  } catch (e) {
    bildirim.value = e.mesaj || 'Aşı işaretlenemedi.'
  }
}

const altNot = computed(() => {
  const v = aktifVeri.value
  if (v.kaynak === 'yukleniyor') return 'Yükleniyor…'
  if (v.kaynak === 'ornek') return `Örnek veri gösteriliyor (${v.neden}).`
  if (sekme.value === 'asi' && v.hasta) return `${v.hasta.adSoyad} için aşı takvimi`
  return 'Veriler sunucudan geliyor.'
})
</script>

<template>
  <SekmeGrubu v-model="sekme" :sekmeler="sekmeler" />

  <p v-if="bildirim" class="rounded-xl bg-ana-acik px-4 py-2 text-sm text-ana-koyu" @click="bildirim = ''">{{ bildirim }}</p>

  <Kart v-if="sekme === 'asi' && ['ERISKIN', 'YOK'].includes(asi.tur)">
    <BosDurum ikon="asi" :mesaj="asi.tur === 'YOK'
      ? 'Takip ettiğin bir çocuk yok. Çocuk aşı takvimi 18 yaş altı için tutulur.'
      : `${asi.hasta?.adSoyad ?? 'Bu kişi'} erişkin; çocuk aşı takvimi yok. Profil'den bir çocuğu seçebilirsin.`" />
  </Kart>

  <template v-else>
    <Kart v-if="takvimli">
      <AyTakvimi :key="sekme + aktifVeri.kaynak" v-model="seciliGun" :kayitlar="satirlar" />
    </Kart>

    <Kart :baslik="takvimli ? seciliGunYazi : 'Bugünün dozları'">
      <ul v-if="gosterilen.length" class="divide-y divide-gray-100">
        <li v-for="s in gosterilen" :key="s.id" class="flex items-center gap-3 py-3">
          <div class="rounded-xl bg-ana-acik p-2 text-ana"><Ikon :ad="s.ikon" :boyut="20" /></div>
          <div class="min-w-0 flex-1">
            <p class="truncate font-medium">{{ s.baslik }}</p>
            <p class="text-sm text-soluk">{{ s.alt }}</p>
            <p v-if="s.ek" class="text-xs text-soluk">{{ s.ek }}</p>
            <button v-if="sekme === 'randevu' && s.kayit.iptalEdilebilir && randevu.kaynak === 'sunucu'"
              type="button" class="mt-1 text-xs font-medium text-hata" @click="iptalEt(s.kayit)">İptal et</button>
          </div>
          <div class="flex flex-col items-end gap-1">
            <Rozet :durum="s.durum" />
            <div v-if="sekme === 'doz' && s.durum === 'BEKLIYOR' && doz.kaynak === 'sunucu'" class="flex flex-col items-end gap-1">
              <Buton tur="ikincil" class="!px-3 !py-1 text-xs" @click="aldim(s.kayit)">Aldım</Buton>
              <button type="button" class="text-xs font-medium text-ana" @click="ertele(s.kayit)">Ertele 15 dk</button>
            </div>
            <Buton v-if="sekme === 'asi' && s.durum !== 'YAPILDI' && asi.kaynak === 'sunucu'"
              tur="ikincil" class="!px-3 !py-1 text-xs" @click="asiYapildi(s.kayit)">Yapıldı</Buton>
          </div>
        </li>
      </ul>
      <BosDurum v-else :ikon="sekme === 'doz' ? 'hap' : 'takvim'"
        :mesaj="sekme === 'asi' ? 'Bu gün için planlı aşı yok.' : sekme === 'doz' ? 'Bugün için doz yok.' : 'Bu gün için randevu yok.'" />
    </Kart>
  </template>

  <template v-if="sekme === 'randevu'">
    <Kart v-if="formAcik" baslik="Randevumu kaydet">
      <RandevuFormu :varsayilan-tarih="seciliGun" @kaydedildi="kaydedildi" @kapat="formAcik = false" />
    </Kart>
    <div v-else class="grid grid-cols-2 gap-2">
      <Buton tur="ikincil" @click="mhrsAc">MHRS'den al</Buton>
      <Buton @click="formAcik = true"><Ikon ad="arti" :boyut="18" /> Randevumu ekle</Buton>
    </div>
  </template>

  <p class="text-center text-xs text-soluk">{{ altNot }}</p>
</template>
