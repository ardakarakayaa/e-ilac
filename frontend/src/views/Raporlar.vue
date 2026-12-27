<script setup>
// Hasta raporları doz geçmişi, aşı takvimi ve randevulardan hesaplanır.
// ADMIN / DOKTOR ayrıca /api/raporlar/kpi ve /api/raporlar/olap ile ambar ve SSAS küpünü görür.
import { ref, computed, onMounted, watch } from 'vue'
import Kart from '../components/Kart.vue'
import Buton from '../components/Buton.vue'
import AnalizKart from '../components/AnalizKart.vue'
import KilitKatman from '../components/KilitKatman.vue'
import { dozGecmisi } from '../api/doz'
import { asiTakviminiGetir } from '../api/asi'
import { randevulariGetir } from '../api/randevu'
import { aktifKullanici, bugunYerel, kpiGorebilir, oturumKullanici, oturumVar } from '../api/istemci'
import { kpiGetir, kpiYenile, olapGetir } from '../api/kpi'
import { raporAnalizi } from '../yardimci/analiz'
import { bugunDosya, pdfKaydet } from '../yardimci/pdf'
import { bildir } from '../yardimci/anlik'

// Ekran renkleri temaya uyar; PDF baskısı açık zeminde koyu tonları kullanır.
const RENK = { ALINDI: 'var(--color-basari)', GEC_ALINDI: 'var(--color-uyari)', KACIRILDI: 'var(--color-hata)' }
const RENK_BASKI = { ALINDI: '#2f6b4f', GEC_ALINDI: '#b45309', KACIRILDI: '#9f1239' }
const DOZ_SERILERI = [
  { anahtar: 'ALINDI', etiket: 'Zamanında' },
  { anahtar: 'GEC_ALINDI', etiket: 'Geç alındı' },
  { anahtar: 'KACIRILDI', etiket: 'Kaçırıldı' },
]
const ASI_SERILERI = [
  { anahtar: 'yapildi', etiket: 'Yapıldı', renk: 'var(--color-basari)', baski: '#2f6b4f' },
  { anahtar: 'geciken', etiket: 'Gecikti', renk: 'var(--color-hata)', baski: '#9f1239' },
  { anahtar: 'yaklasan', etiket: 'Yaklaşıyor', renk: 'var(--color-uyari)', baski: '#b45309' },
  { anahtar: 'planlanan', etiket: 'Planlandı', renk: 'var(--color-soluk)', baski: '#9ca3af' },
]

const doz = ref({ kaynak: 'yukleniyor', liste: [] })
const asi = ref({ kaynak: 'yukleniyor', liste: [], ozet: {} })
const randevu = ref({ kaynak: 'yukleniyor', liste: [] })
const kpiPano = ref(null)
const kpiHata = ref('')
const kpiNot = ref('')
const kpiYukleniyor = ref(false)
const olapPano = ref(null)
const olapHata = ref('')
const olapYukleniyor = ref(false)
const pdfYukleniyor = ref(false)
const adminMi = computed(() => oturumKullanici.value?.rol === 'ADMIN')
const girisVar = computed(() => !!oturumKullanici.value || oturumVar())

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

async function olapYukle() {
  if (!kpiGorebilir()) return
  olapHata.value = ''
  olapYukleniyor.value = true
  try {
    olapPano.value = await olapGetir()
  } catch (e) {
    olapPano.value = null
    olapHata.value = e.mesaj || 'OLAP küpü alınamadı.'
  } finally {
    olapYukleniyor.value = false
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

async function raporlariYukle() {
  if (!girisVar.value) {
    doz.value = { kaynak: 'kilit', liste: [] }
    asi.value = { kaynak: 'kilit', liste: [], ozet: {} }
    randevu.value = { kaynak: 'kilit', liste: [] }
    kpiPano.value = null
    olapPano.value = null
    return
  }
  ;[doz.value, asi.value, randevu.value] = await Promise.all([dozGecmisi(14), asiTakviminiGetir(), randevulariGetir()])
  await kpiYukle()
  await olapYukle()
  if (veriHazir.value && analiz.value.raporHazir === false) {
    bildir('Rapor için yeterli kayıt yok. Doz geçmişi oluşunca rapor üretilebilir.', 'hata')
  }
}

onMounted(raporlariYukle)
watch(oturumKullanici, raporlariYukle)

const ayEtiket = (y, a) => new Date(y, a - 1, 1).toLocaleDateString('tr-TR', { month: 'short', year: '2-digit' })
const oranYuzde = (v) => (v == null || Number.isNaN(Number(v)) ? '–' : `${(Number(v) <= 1 ? Number(v) * 100 : Number(v)).toFixed(1)}%`)
const gecikmeYazi = (v) => (v == null || Number.isNaN(Number(v)) ? '–' : Number(v).toFixed(2))
const kpiEnFazla = computed(() => Math.max(1, ...(kpiPano.value?.aylik ?? []).map((a) => a.tedaviUyumOrani ?? 0)))

// Sadece sonuçlanmış dozlar (bekleyen/iptal/atlanan hariç)
const sonuclanan = computed(() => doz.value.liste.filter((d) => d.durum in RENK_BASKI))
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
  const bugun = bugunYerel()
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
const uyumRenk = (oran) => (oran >= 90 ? 'bg-basari' : oran >= 70 ? 'bg-uyari' : 'bg-hata')
const uyumYazi = (oran) => (oran >= 90 ? 'text-basari' : oran >= 70 ? 'text-uyari' : 'text-hata')

const ornekNotu = computed(() => {
  const n = [doz.value, asi.value, randevu.value].find((v) => v.kaynak === 'ornek')
  return n ? `Örnek veri gösteriliyor (${n.neden}).` : null
})
const hataNotu = computed(() => {
  const n = [doz.value, asi.value, randevu.value].find((v) => v.kaynak === 'hata')
  return n?.neden ?? null
})
const analiz = computed(() => raporAnalizi({
  kpi: kpi.value,
  gunler: gunler.value,
  ilacBazli: ilacBazli.value,
  asi: asi.value,
  ornekMi: !!ornekNotu.value,
}))
const veriHazir = computed(() => ![doz.value, asi.value, randevu.value].some((v) => v.kaynak === 'yukleniyor'))

const dozBolumleri = () => ([
  {
    tur: 'gosterge',
    ogeler: [
      { etiket: 'İlaç uyumu (14 gün)', deger: kpi.value.uyum == null ? '–' : `%${kpi.value.uyum}` },
      { etiket: 'Kaçırılan doz', deger: kpi.value.kacirilan },
      { etiket: 'Zamanında alınan', deger: sonuclanan.value.filter((d) => d.durum === 'ALINDI').length },
      { etiket: 'Geç alınan', deger: sonuclanan.value.filter((d) => d.durum === 'GEC_ALINDI').length },
    ],
  },
  {
    tur: 'yigin',
    baslik: 'Günlük doz durumu',
    gunler: gunler.value.map((g) => ({
      etiket: gunEtiket(g.gun),
      parcalar: DOZ_SERILERI.map((s) => ({ deger: g[s.anahtar], renk: RENK_BASKI[s.anahtar] })),
    })),
  },
  {
    tur: 'tablo',
    baslik: 'Günlük doz tablosu',
    basliklar: ['Gün', 'Zamanında', 'Geç', 'Kaçırıldı'],
    satirlar: gunler.value.map((g) => [gunEtiket(g.gun, true), g.ALINDI, g.GEC_ALINDI, g.KACIRILDI]),
  },
])

const uyumBolumleri = () => ([
  {
    tur: 'gosterge',
    ogeler: [
      { etiket: 'İlaç uyumu (14 gün)', deger: kpi.value.uyum == null ? '–' : `%${kpi.value.uyum}` },
      { etiket: 'Kaçırılan doz', deger: kpi.value.kacirilan },
      { etiket: 'İlaç sayısı', deger: ilacBazli.value.length },
      { etiket: 'En düşük uyum', deger: ilacBazli.value[0] ? `%${ilacBazli.value[0].oran}` : '–' },
    ],
  },
  {
    tur: 'cubuk',
    baslik: 'İlaç bazında uyum (%)',
    ogeler: ilacBazli.value.map((i) => ({ etiket: `${i.ad} · %${i.oran}`, deger: i.oran, renk: '#c41e3a' })),
  },
  {
    tur: 'tablo',
    baslik: 'İlaç uyum tablosu',
    basliklar: ['İlaç', 'Alınan', 'Toplam', 'Uyum'],
    satirlar: ilacBazli.value.map((i) => [i.ad, i.alinan, i.toplam, `%${i.oran}`]),
  },
])

async function raporPdf(tur = 'tam') {
  pdfYukleniyor.value = true
  try {
    const ortak = {
      altBaslik: `${new Date().toLocaleString('tr-TR')}${ornekNotu.value ? ' · örnek veri' : ''}`,
      analiz: analiz.value,
    }
    if (tur === 'doz') {
      await pdfKaydet({
        ...ortak,
        dosyaAdi: `e-ilac-doz-raporu-${bugunDosya()}.pdf`,
        baslik: 'Doz raporu',
        bolumler: dozBolumleri(),
      })
      return
    }
    if (tur === 'uyum') {
      await pdfKaydet({
        ...ortak,
        dosyaAdi: `e-ilac-uyum-raporu-${bugunDosya()}.pdf`,
        baslik: 'Uyum raporu',
        bolumler: uyumBolumleri(),
      })
      return
    }
    await pdfKaydet({
      ...ortak,
      dosyaAdi: `e-ilac-rapor-${bugunDosya()}.pdf`,
      baslik: 'Sağlık raporu',
      bolumler: [
        {
          tur: 'gosterge',
          ogeler: [
            { etiket: 'İlaç uyumu (14 gün)', deger: kpi.value.uyum == null ? '–' : `%${kpi.value.uyum}` },
            { etiket: 'Kaçırılan doz', deger: kpi.value.kacirilan },
            { etiket: 'Aşı tamamlanma', deger: kpi.value.asi == null ? '–' : `%${kpi.value.asi}` },
            { etiket: 'Yaklaşan randevu', deger: kpi.value.randevu },
          ],
        },
        kpiPano.value ? {
          tur: 'gosterge',
          ogeler: [
            { etiket: 'KPI tedavi uyumu', deger: `${kpiPano.value.panel.tedaviUyumOrani ?? '–'}%` },
            { etiket: 'KPI geciken doz', deger: kpiPano.value.panel.gecikenDozSayisi },
            { etiket: 'KPI aşı tamamlanma', deger: `${kpiPano.value.panel.asiTamamlanmaOrani ?? '–'}%` },
            { etiket: 'Karşılanmayan talep', deger: kpiPano.value.panel.karsilanmayanTalep },
          ],
        } : null,
        ...dozBolumleri().filter((b) => b.tur !== 'gosterge'),
        {
          tur: 'cubuk',
          baslik: 'İlaç bazında uyum (%)',
          ogeler: ilacBazli.value.map((i) => ({ etiket: `${i.ad} · %${i.oran}`, deger: i.oran, renk: '#c41e3a' })),
        },
        asi.value.tur === 'COCUK' && asiToplam.value ? {
          tur: 'cubuk',
          baslik: 'Aşı takvimi durumu',
          ogeler: ASI_SERILERI.map((s) => ({ etiket: s.etiket, deger: asi.value.ozet?.[s.anahtar] ?? 0, renk: s.baski })),
        } : null,
      ].filter(Boolean),
    })
  } finally {
    pdfYukleniyor.value = false
  }
}
</script>

<template>
  <div class="space-y-4">
  <KilitKatman v-if="!girisVar"
    baslik="Raporlar kilitli"
    mesaj="İlaç uyumu, aşı durumu ve rapor grafiklerini görüntülemek için giriş yap.">
    <div class="rounded-2xl bg-yuzey p-4 shadow-sm">
      <div class="h-4 w-28 rounded bg-zemin" />
      <div class="mt-3 grid grid-cols-2 gap-2">
        <div class="h-16 rounded-xl bg-hata-acik" />
        <div class="h-16 rounded-xl bg-zemin" />
      </div>
    </div>
    <div class="rounded-2xl bg-yuzey p-4 shadow-sm">
      <div class="flex h-28 items-end gap-1">
        <div class="h-20 flex-1 rounded-t bg-hata/60" />
        <div class="h-24 flex-1 rounded-t bg-hata/60" />
        <div class="h-16 flex-1 rounded-t bg-uyari/60" />
        <div class="h-20 flex-1 rounded-t bg-hata/60" />
      </div>
    </div>
  </KilitKatman>

  <template v-else>
  <Kart baslik="İndirilebilir raporlar" alt-baslik="Doz geçmişi ve ilaç uyumu PDF olarak alınır">
    <div class="grid gap-2">
      <Buton tam-genislik :disabled="pdfYukleniyor || !veriHazir" @click="raporPdf('doz')">
        {{ pdfYukleniyor ? 'Rapor hazırlanıyor…' : 'Doz raporu indir' }}
      </Buton>
      <Buton tur="ikincil" tam-genislik :disabled="pdfYukleniyor || !veriHazir" @click="raporPdf('uyum')">Uyum raporu indir</Buton>
      <Buton tur="hayalet" tam-genislik :disabled="pdfYukleniyor || !veriHazir" @click="raporPdf('tam')">Sağlık raporu indir</Buton>
    </div>
  </Kart>

  <AnalizKart v-if="veriHazir" :analiz="analiz" :pdf-yukleniyor="pdfYukleniyor" @pdf="raporPdf('tam')" />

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
        <div v-if="kpiPano.aylik?.length" class="mt-4">
          <div class="flex gap-2">
            <div class="flex h-32 flex-col justify-between text-[11px] text-soluk">
              <span>%{{ Math.round(kpiEnFazla) }}</span>
              <span>%{{ Math.round(kpiEnFazla / 2) }}</span>
              <span>%0</span>
            </div>
            <div class="flex h-32 flex-1 items-end gap-1 border-b border-l border-cizgi pl-1">
              <div v-for="a in kpiPano.aylik" :key="`${a.yil}-${a.ay}`" class="flex flex-1 flex-col items-center justify-end">
                <span class="mb-0.5 text-[10px] font-medium">{{ a.tedaviUyumOrani ?? '–' }}</span>
                <div class="w-full rounded-t" :style="{ height: `${Math.max(6, ((a.tedaviUyumOrani ?? 0) / kpiEnFazla) * 96)}px`, background: 'var(--color-grafik)' }"
                  :title="`${ayEtiket(a.yil, a.ay)} uyum %${a.tedaviUyumOrani ?? '–'}`" />
              </div>
            </div>
          </div>
          <div class="mt-1 flex gap-1 pl-8 text-center text-[11px] text-soluk">
            <span v-for="a in kpiPano.aylik" :key="`ay-${a.yil}-${a.ay}`" class="flex-1">{{ ayEtiket(a.yil, a.ay) }}</span>
          </div>
        </div>
        <p class="mt-2 text-xs text-soluk">Son ETL: {{ kpiPano.veri?.sonEtlZamani || 'yok' }}</p>
        <Buton v-if="adminMi" class="mt-3" tur="ikincil" @click="kpiTazele">KPI yenile</Buton>
        <p v-if="kpiNot" class="mt-2 text-sm text-ana-koyu">{{ kpiNot }}</p>
      </template>
    </Kart>
    <Kart baslik="SSAS küpü" :alt-baslik="olapPano ? `${olapPano.katalog} · ${olapPano.kup}` : 'Çok boyutlu OLAP'">
      <p v-if="olapHata" class="text-sm text-hata">{{ olapHata }}</p>
      <p v-else-if="olapYukleniyor" class="text-sm text-soluk">Küp yükleniyor…</p>
      <template v-else-if="olapPano">
        <p class="text-xs text-soluk">Kaynak: {{ olapPano.kaynak }}</p>
        <div v-if="olapPano.yillik?.length" class="mt-3 overflow-x-auto">
          <table class="w-full text-left text-sm">
            <thead class="text-xs text-soluk">
              <tr><th class="py-2 font-medium">Yıl</th><th class="font-medium">Planlanan doz</th><th class="font-medium">Uyum oranı</th><th class="font-medium">Gecikme ort.</th><th class="font-medium">Talep</th><th class="font-medium">Vital ölçüm</th><th class="font-medium">Kritik oran</th></tr>
            </thead>
            <tbody>
              <tr v-for="s in olapPano.yillik" :key="s.yil" class="border-t border-cizgi">
                <td class="py-2">{{ s.yil ?? '–' }}</td>
                <td>{{ s.planlananDoz ?? '–' }}</td>
                <td>{{ oranYuzde(s.uyumOrani) }}</td>
                <td>{{ gecikmeYazi(s.gecikmeOrtalamasi) }}</td>
                <td>{{ s.talepSayisi ?? '–' }}</td>
                <td>{{ s.olcumSayisi ?? '–' }}</td>
                <td>{{ oranYuzde(s.kritikOlcumOrani) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <ul v-if="olapPano.vital?.length" class="mt-3 space-y-1 text-sm">
          <li v-for="v in olapPano.vital" :key="v.ad">{{ v.ad }} · {{ v.olcumSayisi }} ölçüm · {{ v.kritikSayisi }} kritik</li>
        </ul>
        <ul v-if="olapPano.bolge?.length" class="mt-3 space-y-1 text-sm">
          <li v-for="b in olapPano.bolge" :key="b.il">{{ b.il }} · {{ b.talepSayisi }} talep · {{ b.karsilanmayanSayisi }} karşılanmayan</li>
        </ul>
      </template>
    </Kart>
  </template>

  <!-- Göstergeler -->
  <div class="grid grid-cols-2 gap-3">
    <div class="rounded-2xl p-4 shadow-sm" :class="kpi.uyum != null && kpi.uyum < 70 ? 'bg-hata-acik' : 'bg-yuzey'">
      <p class="text-xs text-soluk">İlaç uyumu (14 gün)</p>
      <p class="mt-1 text-3xl font-semibold" :class="kpi.uyum != null && kpi.uyum < 70 ? 'text-hata' : ''">{{ kpi.uyum ?? '–' }}<span class="text-lg">%</span></p>
    </div>
    <div class="rounded-2xl p-4 shadow-sm" :class="kpi.kacirilan ? 'bg-hata-acik' : 'bg-yuzey'">
      <p class="text-xs" :class="kpi.kacirilan ? 'text-hata' : 'text-soluk'">Kaçırılan doz</p>
      <p class="mt-1 text-3xl font-semibold" :class="kpi.kacirilan ? 'text-hata' : ''">{{ kpi.kacirilan }}</p>
    </div>
    <div class="rounded-2xl p-4 shadow-sm" :class="kpi.gecikenAsi ? 'bg-hata-acik' : asi.tur === 'ERISKIN' ? 'bg-eriskin-acik' : asi.tur === 'COCUK' ? 'bg-cocuk-acik' : 'bg-yuzey'">
      <p class="text-xs" :class="asi.tur === 'ERISKIN' ? 'text-eriskin' : asi.tur === 'COCUK' ? 'text-cocuk' : 'text-soluk'">
        {{ asi.tur === 'ERISKIN' ? 'Erişkin aşı' : asi.tur === 'COCUK' ? 'Çocuk aşı tamamlanma' : 'Aşı tamamlanma' }}
      </p>
      <p class="mt-1 text-3xl font-semibold">{{ kpi.asi ?? '–' }}<span class="text-lg">%</span></p>
      <p v-if="kpi.gecikenAsi" class="text-xs font-medium text-hata">{{ kpi.gecikenAsi }} aşı gecikti</p>
    </div>
    <div class="rounded-2xl bg-yuzey p-4 shadow-sm">
      <p class="text-xs text-soluk">Yaklaşan randevu</p>
      <p class="mt-1 text-3xl font-semibold">{{ kpi.randevu }}</p>
    </div>
  </div>

  <!-- Günlük doz durumu: yığılmış sütun -->
  <Kart baslik="Günlük doz durumu" alt-baslik="Son 14 gün, sonuçlanan dozlar">
    <div class="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-soluk">
      <span v-for="s in DOZ_SERILERI" :key="s.anahtar" class="flex items-center gap-1.5">
        <span class="h-3 w-3 rounded-sm" :style="{ background: RENK[s.anahtar] }" />{{ s.etiket }}
      </span>
    </div>

    <div v-if="gunler.length" class="relative">
      <div class="flex gap-2">
        <div class="flex h-48 flex-col justify-between text-[11px] text-soluk">
          <span>{{ gunEnFazla }}</span>
          <span>{{ Math.round(gunEnFazla / 2) }}</span>
          <span>0</span>
        </div>
        <div class="relative min-w-0 flex-1">
          <div class="pointer-events-none absolute inset-x-0 top-0 h-48">
            <div class="absolute inset-x-0 top-0 border-t border-dashed border-cizgi" />
            <div class="absolute inset-x-0 top-1/2 border-t border-dashed border-cizgi" />
          </div>
          <div class="flex h-48 items-end gap-1 border-b border-l border-cizgi pl-1">
            <button v-for="g in gunler" :key="g.gun" type="button"
              class="flex h-full flex-1 flex-col justify-end px-[2px] focus:outline-none"
              :class="seciliGun?.gun === g.gun ? 'bg-zemin' : ''"
              :aria-label="`${gunEtiket(g.gun, true)}: ${g.ALINDI} zamanında, ${g.GEC_ALINDI} geç, ${g.KACIRILDI} kaçırıldı`"
              @mouseenter="seciliGun = g" @focus="seciliGun = g" @click="seciliGun = g">
              <div class="flex flex-col-reverse gap-[2px] overflow-hidden rounded-t-[4px]">
                <div v-for="s in DOZ_SERILERI" v-show="g[s.anahtar]" :key="s.anahtar"
                  class="w-full"
                  :style="{ height: `${(g[s.anahtar] / gunEnFazla) * 168}px`, background: RENK[s.anahtar] }" />
              </div>
            </button>
          </div>
        </div>
      </div>
      <div class="mt-1 flex gap-1 pl-7 text-center text-[11px] text-soluk">
        <span v-for="g in gunler" :key="g.gun" class="flex-1">{{ gunEtiket(g.gun) }}</span>
      </div>
      <div class="mt-3 rounded-xl bg-zemin px-3 py-2 text-sm">
        <template v-if="seciliGun">
          <p class="font-medium">{{ gunEtiket(seciliGun.gun, true) }}</p>
          <p class="mt-1 text-soluk">{{ seciliGun.ALINDI }} zamanında · {{ seciliGun.GEC_ALINDI }} geç · {{ seciliGun.KACIRILDI }} kaçırıldı</p>
        </template>
        <p v-else class="text-soluk">Ayrıntı için bir güne dokun. Sütun yüksekliği o günkü doz sayısıdır.</p>
      </div>
      <div class="mt-3 overflow-x-auto">
        <table class="w-full text-left text-sm">
          <thead class="text-xs text-soluk">
            <tr><th class="py-2 font-medium">Gün</th><th class="font-medium">Zamanında</th><th class="font-medium">Geç</th><th class="font-medium">Kaçırıldı</th></tr>
          </thead>
          <tbody>
            <tr v-for="g in gunler" :key="g.gun" class="border-t border-cizgi"
              :class="g.KACIRILDI ? 'bg-hata-acik/70' : g.GEC_ALINDI ? 'bg-uyari-acik/70' : seciliGun?.gun === g.gun ? 'bg-zemin' : ''">
              <td class="py-2">{{ gunEtiket(g.gun, true) }}</td>
              <td>{{ g.ALINDI }}</td>
              <td :class="g.GEC_ALINDI ? 'font-medium text-uyari' : ''">{{ g.GEC_ALINDI }}</td>
              <td :class="g.KACIRILDI ? 'font-medium text-hata' : ''">{{ g.KACIRILDI }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
    <p v-else class="py-6 text-center text-sm text-soluk">Bu dönemde doz kaydı yok.</p>
  </Kart>

  <!-- İlaç bazında uyum: yatay çubuk -->
  <Kart v-if="ilacBazli.length" baslik="İlaç bazında uyum" alt-baslik="Alınan doz / toplam doz">
    <ul class="space-y-4">
      <li v-for="i in ilacBazli" :key="i.ad">
        <div class="flex items-baseline justify-between gap-2 text-sm">
          <span class="min-w-0 truncate">{{ i.ad }}</span>
          <span class="font-semibold" :class="uyumYazi(i.oran)">%{{ i.oran }}</span>
        </div>
        <div class="mt-1.5 h-3.5 rounded-full bg-zemin" :title="`${i.alinan} / ${i.toplam} doz`">
          <div class="h-full rounded-full" :class="uyumRenk(i.oran)" :style="{ width: `${Math.max(i.oran, 2)}%` }" />
        </div>
        <p class="mt-1 text-xs text-soluk">{{ i.alinan }} alınan / {{ i.toplam }} doz · {{ i.toplam - i.alinan }} kaçırılan</p>
      </li>
    </ul>
  </Kart>

  <!-- Aşı durumu: tek yığılmış çubuk -->
  <Kart v-if="asi.tur === 'COCUK' && asiToplam" baslik="Çocuk aşı takvimi durumu" :alt-baslik="asi.hasta?.adSoyad"
    class="border-l-4 border-cocuk">
    <p class="mb-3 inline-flex rounded-full bg-cocuk-acik px-2.5 py-0.5 text-xs font-medium text-cocuk">Çocuk aşıları</p>
    <div class="flex h-5 gap-[2px] overflow-hidden rounded-md">
      <div v-for="s in ASI_SERILERI" v-show="asi.ozet[s.anahtar]" :key="s.anahtar"
        :title="`${s.etiket}: ${asi.ozet[s.anahtar]}`"
        :style="{ flex: asi.ozet[s.anahtar], background: s.renk }" />
    </div>
    <ul class="mt-3 grid grid-cols-2 gap-2 text-sm">
      <li v-for="s in ASI_SERILERI" :key="s.anahtar" class="flex items-center gap-2 rounded-xl px-3 py-2"
        :class="s.anahtar === 'geciken' && asi.ozet.geciken ? 'bg-hata-acik text-hata' : 'bg-cocuk-acik/70'">
        <span class="h-3 w-3 rounded-sm" :style="{ background: s.renk }" />
        <span>{{ s.etiket }}</span>
        <span class="ml-auto font-semibold">{{ asi.ozet[s.anahtar] ?? 0 }}</span>
        <span class="text-xs opacity-80">%{{ Math.round((100 * (asi.ozet[s.anahtar] ?? 0)) / asiToplam) }}</span>
      </li>
    </ul>
  </Kart>

  <Kart v-else-if="asi.tur === 'ERISKIN'" baslik="Erişkin aşı önerileri" :alt-baslik="asi.hasta?.adSoyad"
    class="border-l-4 border-eriskin">
    <p class="mb-3 inline-flex rounded-full bg-eriskin-acik px-2.5 py-0.5 text-xs font-medium text-eriskin">Erişkin aşıları</p>
    <ul class="space-y-2 text-sm">
      <li v-if="asi.oneriler?.saglikliEriskin?.length" class="rounded-xl bg-eriskin-acik/70 px-3 py-2">Sağlıklı erişkin: {{ asi.oneriler.saglikliEriskin.join(', ') }}</li>
      <li v-if="asi.oneriler?.yas65VeUzeri?.length" class="rounded-xl bg-eriskin-acik/70 px-3 py-2">65 yaş ve üzeri: {{ asi.oneriler.yas65VeUzeri.join(', ') }}</li>
      <li v-if="asi.oneriler?.gebeler?.length" class="rounded-xl bg-eriskin-acik/70 px-3 py-2">Gebeler: {{ asi.oneriler.gebeler.join(', ') }}</li>
      <li v-if="asi.oneriler?.riskGrubu?.length" class="rounded-xl bg-eriskin-acik/70 px-3 py-2">Risk grubu: {{ asi.oneriler.riskGrubu.join(', ') }}</li>
    </ul>
    <p v-if="asi.oneriler?.not" class="mt-2 text-xs text-soluk">{{ asi.oneriler.not }}</p>
  </Kart>

  <p v-if="hataNotu" class="text-center text-sm text-hata">{{ hataNotu }}</p>
  <p v-else class="text-center text-xs text-soluk">Veriler sunucudan geliyor.</p>
  </template>
  </div>
</template>
