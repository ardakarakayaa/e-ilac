<script setup>
import { computed, onMounted, ref } from 'vue'
import Kart from '../components/Kart.vue'
import Rozet from '../components/Rozet.vue'
import Buton from '../components/Buton.vue'
import BosDurum from '../components/BosDurum.vue'
import SekmeGrubu from '../components/SekmeGrubu.vue'
import { aktifKullanici, oturumVar, vitalYazabilir } from '../api/istemci'
import { bildirimOkundu, bildirimler, bildirimleriOkundu, doktorHastalari, kontrolGuncelle, raporluIlaclar, vitalKaydet, vitaller } from '../api/takip'
import { dozAlindi } from '../api/doz'
import { yakinDurum, yakinHastalarim, yakinlar } from '../api/yakin'
import { tarihYaz } from '../veri/ornek'

const kullanici = aktifKullanici()
const sekme = ref(kullanici?.rol === 'DOKTOR' ? 'doktor' : 'vital')
const sekmeler = computed(() => {
  const liste = [
    { deger: 'vital', etiket: 'Ölçüm' },
    { deger: 'rapor', etiket: 'Rapor' },
    { deger: 'bildirim', etiket: 'Bildirim' },
    { deger: 'yakin', etiket: 'Yakın' },
  ]
  if (kullanici?.rol === 'DOKTOR') liste.unshift({ deger: 'doktor', etiket: 'Panel' })
  return liste
})

const yukleniyor = ref(false)
const hata = ref('')
const bildirimNotu = ref('')
const vital = ref(null)
const rapor = ref(null)
const kutu = ref(null)
const yakinOzet = ref(null)
const yakinListe = ref(null)
const doktor = ref(null)
const form = ref({ tur: 'NABIZ', deger: '', kaynak: 'MANUEL', notlar: '' })
const kontrolTarih = ref('')

const TURLER = [
  { kod: 'NABIZ', ad: 'Nabız' },
  { kod: 'KAN_SEKERI', ad: 'Kan şekeri' },
  { kod: 'SISTOLIK', ad: 'Sistolik' },
  { kod: 'DIASTOLIK', ad: 'Diyastolik' },
  { kod: 'ATES', ad: 'Ateş' },
  { kod: 'SPO2', ad: 'SpO2' },
]

async function yukle() {
  hata.value = ''
  if (!oturumVar()) {
    hata.value = 'Bu ekran için Profil sekmesinden giriş yap.'
    return
  }
  yukleniyor.value = true
  try {
    const isler = [
      vitaller(30).then((v) => { vital.value = v }),
      raporluIlaclar().then((v) => { rapor.value = v }),
      bildirimler().then((v) => { kutu.value = v }),
      yakinDurum(7).then((v) => { yakinOzet.value = v }).catch(() => { yakinOzet.value = null }),
      yakinlar().then((v) => { yakinListe.value = v }).catch(() => { yakinListe.value = null }),
      yakinHastalarim().catch(() => null),
    ]
    if (kullanici?.rol === 'DOKTOR') isler.push(doktorHastalari().then((v) => { doktor.value = v }).catch(() => { doktor.value = null }))
    const sonuclar = await Promise.allSettled(isler)
    const ilkHata = sonuclar.find((s) => s.status === 'rejected')
    if (ilkHata && !vital.value && !rapor.value && !kutu.value) {
      hata.value = ilkHata.reason?.mesaj || 'Takip verileri alınamadı. Hasta seçimini Profil’den kontrol et.'
    }
  } catch (e) {
    hata.value = e.mesaj || 'Takip verileri alınamadı.'
  } finally {
    yukleniyor.value = false
  }
}

onMounted(yukle)

async function olcumKaydet() {
  bildirimNotu.value = ''
  try {
    const c = await vitalKaydet({
      tur: form.value.tur,
      deger: Number(String(form.value.deger).replace(',', '.')),
      kaynak: form.value.kaynak,
      notlar: form.value.notlar || undefined,
    })
    bildirimNotu.value = c.mesaj || 'Ölçüm kaydedildi.'
    form.value.deger = ''
    form.value.notlar = ''
    vital.value = await vitaller(30)
  } catch (e) {
    bildirimNotu.value = e.mesaj || 'Ölçüm kaydedilemedi.'
  }
}

async function okundu(id) {
  await bildirimOkundu(id)
  kutu.value = await bildirimler()
}

async function hepsiniOku() {
  await bildirimleriOkundu()
  kutu.value = await bildirimler()
}

async function dozIsaretle(d) {
  try {
    const c = await dozAlindi(d.dozId)
    bildirimNotu.value = c.mesaj || 'Doz işaretlendi.'
    yakinOzet.value = await yakinDurum(7)
  } catch (e) {
    bildirimNotu.value = e.mesaj || 'Doz işaretlenemedi.'
  }
}

async function kontrolKaydet(receteId) {
  if (!kontrolTarih.value) return
  try {
    await kontrolGuncelle(receteId, kontrolTarih.value)
    rapor.value = await raporluIlaclar()
    bildirimNotu.value = 'Kontrol tarihi güncellendi.'
  } catch (e) {
    bildirimNotu.value = e.mesaj || 'Kontrol tarihi güncellenemedi.'
  }
}

const enFazlaOlcum = (tur) => Math.max(1, ...(tur.olcumler ?? []).map((o) => Number(o.deger) || 0))
</script>

<template>
  <SekmeGrubu v-model="sekme" :sekmeler="sekmeler" />
  <p v-if="bildirimNotu" class="rounded-xl bg-ana-acik px-4 py-2 text-sm text-ana-koyu" @click="bildirimNotu = ''">{{ bildirimNotu }}</p>
  <p v-if="hata" class="text-sm text-hata">{{ hata }}</p>
  <p v-else-if="yukleniyor" class="text-center text-sm text-soluk">Yükleniyor…</p>

  <template v-else-if="sekme === 'doktor'">
    <Kart baslik="Doktor paneli" alt-baslik="Raporlu hastalar, öncelik sırasıyla">
      <ul v-if="doktor?.hastalar?.length" class="divide-y divide-gray-100">
        <li v-for="h in doktor.hastalar" :key="`${h.hastaId}-${h.receteId}`" class="py-3">
          <div class="flex items-start justify-between gap-2">
            <div>
              <p class="font-medium">{{ h.hastaAdSoyad }}</p>
              <p class="text-sm text-soluk">Rapor {{ h.raporBitis }} · kontrol {{ h.kontrolTarihi || 'yok' }}</p>
              <p class="text-xs text-soluk">Uyum %{{ h.uyumYuzdesi30Gun ?? '–' }} · kritik stok {{ h.kritikStokIlacSayisi }}</p>
            </div>
            <Rozet :durum="h.oncelik" />
          </div>
        </li>
      </ul>
      <BosDurum v-else mesaj="Raporlu hasta yok." />
    </Kart>
  </template>

  <template v-else-if="sekme === 'vital'">
    <Kart v-if="vitalYazabilir()" baslik="Ölçüm gir" alt-baslik="Hasta, yakını veya yönetici kaydedebilir">
      <form class="space-y-3" @submit.prevent="olcumKaydet">
        <select v-model="form.tur" class="w-full rounded-xl border border-gray-200 bg-yuzey px-3 py-2.5">
          <option v-for="t in TURLER" :key="t.kod" :value="t.kod">{{ t.ad }}</option>
        </select>
        <input v-model="form.deger" required inputmode="decimal" placeholder="Değer" class="w-full rounded-xl border border-gray-200 px-3 py-2.5" />
        <select v-model="form.kaynak" class="w-full rounded-xl border border-gray-200 bg-yuzey px-3 py-2.5">
          <option value="MANUEL">Manuel</option>
          <option value="CIHAZ">Cihaz</option>
        </select>
        <input v-model="form.notlar" maxlength="200" placeholder="Not (isteğe bağlı)" class="w-full rounded-xl border border-gray-200 px-3 py-2.5" />
        <Buton type="submit" tam-genislik>Kaydet</Buton>
      </form>
    </Kart>
    <Kart v-else baslik="Ölçümler" alt-baslik="Doktor ölçümleri görür, kayıt giremez" />

    <Kart v-for="t in vital?.turler ?? []" :key="t.kod" :baslik="t.ad" :alt-baslik="`${t.olcumSayisi} ölçüm · ortalama ${t.ortalama} ${t.birim}`">
      <div class="mb-3 flex items-end justify-between">
        <p class="text-3xl font-semibold">{{ t.sonDeger }} <span class="text-base font-normal text-soluk">{{ t.birim }}</span></p>
        <Rozet :durum="t.sonDurum" />
      </div>
      <p class="mb-3 text-xs text-soluk">Kritik aralık: {{ t.kritikAlt }}–{{ t.kritikUst }} · son: {{ tarihYaz(t.sonOlcumZamani, true) }}</p>
      <div class="flex h-20 items-end gap-1">
        <div v-for="o in t.olcumler" :key="o.olcumId" class="flex-1 rounded-t"
          :class="o.durum === 'NORMAL' ? 'bg-ana' : 'bg-hata'"
          :style="{ height: `${Math.max(8, (Number(o.deger) / enFazlaOlcum(t)) * 80)}px` }"
          :title="`${o.deger} ${t.birim} · ${o.olcumZamani}`" />
      </div>
    </Kart>
    <BosDurum v-if="vital && !vital.turler?.length" mesaj="Son 30 günde ölçüm yok." />
  </template>

  <template v-else-if="sekme === 'rapor'">
    <div class="grid grid-cols-2 gap-3">
      <div class="rounded-2xl bg-yuzey p-4 shadow-sm"><p class="text-xs text-soluk">Rapor</p><p class="text-2xl font-semibold">{{ rapor?.ozet?.raporSayisi ?? 0 }}</p></div>
      <div class="rounded-2xl bg-yuzey p-4 shadow-sm"><p class="text-xs text-soluk">Stok uyarısı</p><p class="text-2xl font-semibold">{{ rapor?.ozet?.stokUyarisi ?? 0 }}</p></div>
    </div>
    <Kart v-for="r in rapor?.raporlar ?? []" :key="r.receteId" :baslik="r.receteNo || `Reçete ${r.receteId}`" :alt-baslik="r.doktor?.adSoyad">
      <div class="mb-2 flex gap-2"><Rozet :durum="r.raporDurumu" /><Rozet :durum="r.kontrolDurumu" /></div>
      <p class="text-sm text-soluk">Bitiş {{ r.raporBitis }} · kontrol {{ r.kontrolTarihi || 'planlanmadı' }}</p>
      <ul class="mt-3 space-y-2">
        <li v-for="i in r.ilaclar" :key="i.receteKalemId" class="rounded-xl bg-zemin px-3 py-2 text-sm">
          <div class="flex justify-between gap-2"><span>{{ i.ilacAd }}</span><Rozet :durum="i.stokDurumu" /></div>
          <p class="text-xs text-soluk">Kalan {{ i.kalanAdet }} · {{ i.yeterlilikGun }} gün yeter</p>
        </li>
      </ul>
      <ul v-if="r.uyarilar?.length" class="mt-3 space-y-1 text-sm">
        <li v-for="u in r.uyarilar" :key="u.kod + (u.ilacId || '')" :class="u.seviye === 'KRITIK' ? 'text-hata' : 'text-uyari'">{{ u.mesaj }}</li>
      </ul>
      <form class="mt-3 flex gap-2" @submit.prevent="kontrolKaydet(r.receteId)">
        <input v-model="kontrolTarih" type="date" class="flex-1 rounded-xl border border-gray-200 px-3 py-2 text-sm" />
        <Buton type="submit" tur="ikincil">Kontrol</Buton>
      </form>
    </Kart>
    <BosDurum v-if="rapor && !rapor.raporlar?.length" mesaj="Raporlu ilaç yok." />
  </template>

  <template v-else-if="sekme === 'bildirim'">
    <Kart baslik="Bildirim kutusu" :alt-baslik="`${kutu?.okunmamisSayisi ?? 0} okunmamış`">
      <Buton v-if="kutu?.okunmamisSayisi" tur="ikincil" class="mb-3" @click="hepsiniOku">Tümünü okundu yap</Buton>
      <ul v-if="kutu?.bildirimler?.length" class="divide-y divide-gray-100">
        <li v-for="b in kutu.bildirimler" :key="b.bildirimId" class="py-3">
          <div class="flex items-start justify-between gap-2">
            <div>
              <p class="text-xs text-soluk">{{ b.tur }} · {{ tarihYaz(b.olusturmaZamani, true) }}</p>
              <p :class="b.okunduMu ? 'text-soluk' : 'font-medium'">{{ b.mesaj }}</p>
            </div>
            <button v-if="!b.okunduMu" type="button" class="text-xs font-medium text-ana" @click="okundu(b.bildirimId)">Okundu</button>
          </div>
        </li>
      </ul>
      <BosDurum v-else mesaj="Bildirim yok." />
    </Kart>
  </template>

  <template v-else>
    <Kart v-if="yakinOzet" baslik="İlacını içti mi?" :alt-baslik="yakinOzet.hasta?.adSoyad">
      <p class="text-sm">{{ yakinOzet.ozet?.metin }}</p>
      <p class="mt-1 text-xs text-soluk">30 günlük uyum: %{{ yakinOzet.uyumYuzdesi30Gun ?? '–' }}</p>
      <ul class="mt-3 divide-y divide-gray-100">
        <li v-for="d in yakinOzet.dozlar" :key="d.dozId" class="flex items-center justify-between gap-2 py-2">
          <div>
            <p class="text-sm font-medium">{{ d.ilacAd }}</p>
            <p class="text-xs text-soluk">{{ d.etiket?.metin }} <span v-if="d.isaretleyen">· {{ d.isaretleyen.adSoyad }}</span></p>
          </div>
          <Buton v-if="d.onaylayabilirMi && d.durum === 'BEKLIYOR'" tur="ikincil" class="!px-3 !py-1 text-xs" @click="dozIsaretle(d)">İçti</Buton>
        </li>
      </ul>
    </Kart>
    <Kart v-if="yakinListe" baslik="Yakınlar" :alt-baslik="yakinListe.onayModuAciklama">
      <ul class="divide-y divide-gray-100">
        <li v-for="s in yakinListe.matris" :key="`${s.taraf}-${s.kullaniciId}`" class="py-2 text-sm">
          <p class="font-medium">{{ s.adSoyad }} <span class="text-soluk">· {{ s.iliski || s.taraf }}</span></p>
          <p class="text-xs text-soluk">Onay: {{ s.dozOnay }} · ilaç ekler: {{ s.ilacEkler ? 'evet' : 'hayır' }}</p>
        </li>
      </ul>
    </Kart>
    <BosDurum v-if="!yakinOzet && !yakinListe" mesaj="Yakın bilgisi alınamadı." />
  </template>
</template>
