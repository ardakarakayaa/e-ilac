<script setup>
// Hasta raporları doz geçmişi, aşı takvimi ve randevulardan hesaplanır.
// ADMIN / DOKTOR ayrıca /api/raporlar/kpi ile veri ambarı panosunu görür.
import { ref, computed, onMounted } from 'vue'
import Kart from '../components/Kart.vue'
import Buton from '../components/Buton.vue'
import { dozGecmisi } from '../api/doz'
import { asiTakviminiGetir } from '../api/asi'
import { randevulariGetir } from '../api/randevu'
import { aktifKullanici, kpiGorebilir } from '../api/istemci'
import { kpiGetir, kpiYenile } from '../api/kpi'

// Durum renkleri (renk körlüğü denetiminden geçti; yanlarında her zaman etiket/legend var)
const RENK = { ALINDI: '#0f8a5f', GEC_ALINDI: '#e9a320', KACIRILDI: '#c5283d' }
const DOZ_SERILERI = [
  { anahtar: 'ALINDI', etiket: 'Zamanında' },
  { anahtar: 'GEC_ALINDI', etiket: 'Geç alındı' },
  { anahtar: 'KACIRILDI', etiket: 'Kaçırıldı' },
]
const ASI_SERILERI = [
  { anahtar: 'yapildi', etiket: 'Yapıldı', renk: '#0f8a5f' },
  { anahtar: 'geciken', etiket: 'Gecikti', renk: '#c5283d' },
  { anahtar: 'yaklasan', etiket: 'Yaklaşıyor', renk: '#e9a320' },
  { anahtar: 'planlanan', etiket: 'Planlandı', renk: '#b8bec7' },
]

const doz = ref({ kaynak: 'yukleniyor', liste: [] })
const asi = ref({ kaynak: 'yukleniyor', liste: [], ozet: {} })
const randevu = ref({ kaynak: 'yukleniyor', liste: [] })
const kpiPano = ref(null)
const kpiHata = ref('')
const kpiNot = ref('')
const kpiYukleniyor = ref(false)
const adminMi = computed(() => aktifKullanici()?.rol === 'ADMIN')

async function kpiYukle() {
  if (!kpiGorebilir()) return
  kpiHata.value = ''
  kpiYukleniyor.value = true
  try {
    kpiPano.value = await kpiGetir(12)
  } catch (e) {
    kpiPano.value = null
    kpiHata.value = e.mesaj || 'KPI alınamadı.'
  } finally {
    kpiYukleniyor.value = false
  }
}

async function kpiTazele() {
  kpiNot.value = ''
  try {
    const c = await kpiYenile(35)
    kpiNot.value = `${c.yuklenenSatir ?? 0} satır yüklendi.`
    await kpiYukle()
  } catch (e) {
    kpiNot.value = e.mesaj || 'KPI yenilenemedi.'
  }
}

onMounted(async () => {
  ;[doz.value, asi.value, randevu.value] = await Promise.all([dozGecmisi(14), asiTakviminiGetir(), randevulariGetir()])
  await kpiYukle()
})

const ayEtiket = (y, a) => new Date(y, a - 1, 1).toLocaleDateString('tr-TR', { month: 'short', year: '2-digit' })
const kpiEnFazla = computed(() => Math.max(1, ...(kpiPano.value?.aylik ?? []).map((a) => a.tedaviUyumOrani ?? 0)))

// Sadece sonuçlanmış dozlar (bekleyen/iptal/atlanan hariç)
const sonuclanan = computed(() => doz.value.liste.filter((d) => d.durum in RENK))
const yuzde = (a, b) => (b ? Math.round((100 * a) / b) : null)

const gunler = computed(() => {
  const m = new Map()
  for (const d of sonuclanan.value) {
    const g = d.planlananZaman.slice(0, 10)
    if (!m.has(g)) m.set(g, { gun: g, ALINDI: 0, GEC_ALINDI: 0, KACIRILDI: 0 })
    m.get(g)[d.durum]++
  }
  return [...m.values()].sort((a, b) => a.gun.localeCompare(b.gun)).slice(-14)
})
const gunEnFazla = computed(() => Math.max(1, ...gunler.value.map((g) => g.ALINDI + g.GEC_ALINDI + g.KACIRILDI)))

const ilacBazli = computed(() => {
  const m = new Map()
  for (const d of sonuclanan.value) {
    const x = m.get(d.ilacAd) ?? { ad: d.ilacAd, alinan: 0, toplam: 0 }
    x.toplam++
    if (d.durum !== 'KACIRILDI') x.alinan++
    m.set(d.ilacAd, x)
  }
  return [...m.values()].map((x) => ({ ...x, oran: yuzde(x.alinan, x.toplam) })).sort((a, b) => a.oran - b.oran)
})

const kpi = computed(() => {
  const s = sonuclanan.value
  const alinan = s.filter((d) => d.durum !== 'KACIRILDI').length
  const bugun = new Date().toISOString().slice(0, 10)
  return {
    uyum: yuzde(alinan, s.length),
    kacirilan: s.filter((d) => d.durum === 'KACIRILDI').length,
    asi: asi.value.ozet?.vadesiGelenTamamlanmaYuzdesi,
    gecikenAsi: asi.value.ozet?.geciken ?? 0,
    randevu: randevu.value.liste.filter((r) => ['PLANLANDI', 'YAKLASIYOR'].includes(r.durum) && r.tarih.slice(0, 10) >= bugun).length,
  }
})

const asiToplam = computed(() => ASI_SERILERI.reduce((t, s) => t + (asi.value.ozet?.[s.anahtar] ?? 0), 0))

// Dokunma/üzerine gelme ile gün detayı
const seciliGun = ref(null)
const gunEtiket = (g, uzun = false) =>
  new Date(g + 'T00:00').toLocaleDateString('tr-TR', uzun ? { day: 'numeric', month: 'long', weekday: 'long' } : { day: 'numeric' })
const tabloAcik = ref(false)

const ornekNotu = computed(() => {
  const n = [doz.value, asi.value, randevu.value].find((v) => v.kaynak === 'ornek')
  return n ? `Örnek veri gösteriliyor (${n.neden}).` : null
})
</script>

<template>
  <template v-if="kpiGorebilir()">
    <Kart baslik="KPI panosu" :alt-baslik="kpiPano ? `${kpiPano.donem}${kpiPano.veri?.guncelMi ? '' : ' · veri eski'}` : 'Veri ambarı göstergeleri'">
      <p v-if="kpiHata" class="text-sm text-hata">{{ kpiHata }}</p>
      <p v-else-if="kpiYukleniyor" class="text-sm text-soluk">Yükleniyor…</p>
      <template v-else-if="kpiPano">
        <div class="grid grid-cols-2 gap-3">
          <div><p class="text-xs text-soluk">Tedavi uyumu</p><p class="text-2xl font-semibold">{{ kpiPano.panel.tedaviUyumOrani ?? '–' }}%</p></div>
          <div><p class="text-xs text-soluk">Geciken doz</p><p class="text-2xl font-semibold">{{ kpiPano.panel.gecikenDozSayisi }}</p></div>
          <div><p class="text-xs text-soluk">Aşı tamamlanma</p><p class="text-2xl font-semibold">{{ kpiPano.panel.asiTamamlanmaOrani ?? '–' }}%</p></div>
          <div><p class="text-xs text-soluk">Karşılanmayan talep</p><p class="text-2xl font-semibold">{{ kpiPano.panel.karsilanmayanTalep }}</p></div>
          <div><p class="text-xs text-soluk">Kritik vital uyarı</p><p class="text-2xl font-semibold">{{ kpiPano.panel.kritikVitalUyari }}</p></div>
        </div>
        <div v-if="kpiPano.aylik?.length" class="mt-4 flex h-28 items-end gap-1 border-b border-gray-200">
          <div v-for="a in kpiPano.aylik" :key="`${a.yil}-${a.ay}`" class="flex flex-1 flex-col items-center justify-end">
            <div class="w-full rounded-t bg-ana" :style="{ height: `${Math.max(6, ((a.tedaviUyumOrani ?? 0) / kpiEnFazla) * 90)}px` }"
              :title="`${ayEtiket(a.yil, a.ay)} uyum %${a.tedaviUyumOrani ?? '–'}`" />
            <span class="mt-1 text-[10px] text-soluk">{{ ayEtiket(a.yil, a.ay) }}</span>
          </div>
        </div>
        <p class="mt-2 text-xs text-soluk">Son ETL: {{ kpiPano.veri?.sonEtlZamani || 'yok' }}</p>
        <Buton v-if="adminMi" class="mt-3" tur="ikincil" @click="kpiTazele">KPI yenile</Buton>
        <p v-if="kpiNot" class="mt-2 text-sm text-ana-koyu">{{ kpiNot }}</p>
      </template>
    </Kart>
  </template>

  <!-- Göstergeler -->
  <div class="grid grid-cols-2 gap-3">
    <div class="rounded-2xl bg-yuzey p-4 shadow-sm">
      <p class="text-xs text-soluk">İlaç uyumu (14 gün)</p>
      <p class="mt-1 text-3xl font-semibold">{{ kpi.uyum ?? '–' }}<span class="text-lg">%</span></p>
    </div>
    <div class="rounded-2xl bg-yuzey p-4 shadow-sm">
      <p class="text-xs text-soluk">Kaçırılan doz</p>
      <p class="mt-1 text-3xl font-semibold">{{ kpi.kacirilan }}</p>
    </div>
    <div class="rounded-2xl bg-yuzey p-4 shadow-sm">
      <p class="text-xs text-soluk">Aşı tamamlanma</p>
      <p class="mt-1 text-3xl font-semibold">{{ kpi.asi ?? '–' }}<span class="text-lg">%</span></p>
      <p v-if="kpi.gecikenAsi" class="text-xs text-hata">{{ kpi.gecikenAsi }} aşı gecikti</p>
    </div>
    <div class="rounded-2xl bg-yuzey p-4 shadow-sm">
      <p class="text-xs text-soluk">Yaklaşan randevu</p>
      <p class="mt-1 text-3xl font-semibold">{{ kpi.randevu }}</p>
    </div>
  </div>

  <!-- Günlük doz durumu: yığılmış sütun -->
  <Kart baslik="Günlük doz durumu" alt-baslik="Son 14 gün, sonuçlanan dozlar">
    <div class="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-soluk">
      <span v-for="s in DOZ_SERILERI" :key="s.anahtar" class="flex items-center gap-1.5">
        <span class="h-2.5 w-2.5 rounded-sm" :style="{ background: RENK[s.anahtar] }" />{{ s.etiket }}
      </span>
    </div>

    <div v-if="gunler.length" class="relative">
      <div class="flex h-40 items-end gap-1 border-b border-gray-200">
        <button v-for="g in gunler" :key="g.gun" type="button"
          class="flex h-full flex-1 flex-col justify-end px-[3px] focus:outline-none"
          :class="seciliGun?.gun === g.gun ? 'bg-gray-100' : ''"
          :aria-label="`${gunEtiket(g.gun, true)}: ${g.ALINDI} zamanında, ${g.GEC_ALINDI} geç, ${g.KACIRILDI} kaçırıldı`"
          @mouseenter="seciliGun = g" @focus="seciliGun = g" @click="seciliGun = g">
          <div class="flex flex-col-reverse gap-[2px] overflow-hidden rounded-t-[4px]">
            <div v-for="s in DOZ_SERILERI" v-show="g[s.anahtar]" :key="s.anahtar"
              class="w-full"
              :style="{ height: `${(g[s.anahtar] / gunEnFazla) * 140}px`, background: RENK[s.anahtar] }" />
          </div>
        </button>
      </div>
      <div class="mt-1 flex gap-1 text-center text-[10px] text-soluk">
        <span v-for="(g, i) in gunler" :key="g.gun" class="flex-1">{{ i % 2 === gunler.length % 2 ? '' : gunEtiket(g.gun) }}</span>
      </div>
      <p class="mt-2 min-h-5 text-sm">
        <template v-if="seciliGun">
          <span class="font-medium">{{ gunEtiket(seciliGun.gun, true) }}:</span>
          {{ seciliGun.ALINDI }} zamanında · {{ seciliGun.GEC_ALINDI }} geç · {{ seciliGun.KACIRILDI }} kaçırıldı
        </template>
        <span v-else class="text-soluk">Ayrıntı için bir güne dokun.</span>
      </p>
    </div>
    <p v-else class="py-6 text-center text-sm text-soluk">Bu dönemde doz kaydı yok.</p>

    <button type="button" class="mt-2 text-xs font-medium text-ana" @click="tabloAcik = !tabloAcik">
      {{ tabloAcik ? 'Tabloyu gizle' : 'Tablo olarak göster' }}
    </button>
    <table v-if="tabloAcik" class="mt-2 w-full text-left text-xs">
      <thead class="text-soluk"><tr><th class="py-1">Gün</th><th>Zamanında</th><th>Geç</th><th>Kaçırıldı</th></tr></thead>
      <tbody>
        <tr v-for="g in gunler" :key="g.gun" class="border-t border-gray-100">
          <td class="py-1">{{ gunEtiket(g.gun, true) }}</td><td>{{ g.ALINDI }}</td><td>{{ g.GEC_ALINDI }}</td><td>{{ g.KACIRILDI }}</td>
        </tr>
      </tbody>
    </table>
  </Kart>

  <!-- İlaç bazında uyum: yatay çubuk -->
  <Kart v-if="ilacBazli.length" baslik="İlaç bazında uyum" alt-baslik="Alınan doz / toplam doz">
    <ul class="space-y-3">
      <li v-for="i in ilacBazli" :key="i.ad">
        <div class="flex justify-between text-sm"><span>{{ i.ad }}</span><span class="font-medium">%{{ i.oran }}</span></div>
        <div class="mt-1 h-2.5 rounded-full bg-gray-100" :title="`${i.alinan} / ${i.toplam} doz`">
          <div class="h-full rounded-full bg-ana" :style="{ width: `${i.oran}%` }" />
        </div>
        <p class="mt-0.5 text-xs text-soluk">{{ i.alinan }} / {{ i.toplam }} doz</p>
      </li>
    </ul>
  </Kart>

  <!-- Aşı durumu: tek yığılmış çubuk -->
  <Kart v-if="asi.tur === 'COCUK' && asiToplam" baslik="Aşı takvimi durumu" :alt-baslik="asi.hasta?.adSoyad">
    <div class="flex h-4 gap-[2px] overflow-hidden rounded-[4px]">
      <div v-for="s in ASI_SERILERI" v-show="asi.ozet[s.anahtar]" :key="s.anahtar"
        :title="`${s.etiket}: ${asi.ozet[s.anahtar]}`"
        :style="{ flex: asi.ozet[s.anahtar], background: s.renk }" />
    </div>
    <ul class="mt-3 grid grid-cols-2 gap-2 text-sm">
      <li v-for="s in ASI_SERILERI" :key="s.anahtar" class="flex items-center gap-2">
        <span class="h-2.5 w-2.5 rounded-sm" :style="{ background: s.renk }" />
        {{ s.etiket }} <span class="ml-auto font-medium">{{ asi.ozet[s.anahtar] ?? 0 }}</span>
      </li>
    </ul>
  </Kart>

  <p class="text-center text-xs text-soluk">{{ ornekNotu ?? 'Veriler sunucudan geliyor.' }}</p>
</template>
