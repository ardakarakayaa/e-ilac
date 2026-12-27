<script setup>
// Takvim: Günlük (o günün ilaçları, doktor ve aşı randevuları) ve Aylık (renkli randevu günleri, ilaçlar).
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import Kart from '../components/Kart.vue'
import DerinKutu from '../components/DerinKutu.vue'
import Rozet from '../components/Rozet.vue'
import Ikon from '../components/Ikon.vue'
import SekmeGrubu from '../components/SekmeGrubu.vue'
import BosDurum from '../components/BosDurum.vue'
import Buton from '../components/Buton.vue'
import AcilirKutu from '../components/AcilirKutu.vue'
import AylikTakvim from '../components/AylikTakvim.vue'
import RandevuFormu from '../components/RandevuFormu.vue'
import KilitKatman from '../components/KilitKatman.vue'
import { randevulariGetir, randevuIptal, MHRS_ADRES } from '../api/randevu'
import { asiGeriAl, asiTakviminiGetir, asiUygulandi, ulusalAsiTakvimiGetir } from '../api/asi'
import { bugunkuDozlar, dozAlindi, dozErtele, dozGecmisi } from '../api/doz'
import { hastaIlaclari } from '../api/yakin'
import { bugunYerel, erisilenHastalar, hastaSec, oturumKullanici, oturumVar, seciliHastaId } from '../api/istemci'
import { bildir } from '../yardimci/anlik'
import { gunAnahtari, gundekiDozlar, gunEkle, saatYaz } from '../yardimci/dozZamani'
import { randevuTuru, TUR } from '../yardimci/randevuTuru'
import { tarihYaz } from '../veri/ornek'

const sekme = ref('gun')
const sekmeler = [{ deger: 'gun', etiket: 'Günlük' }, { deger: 'ay', etiket: 'Aylık' }]
const girisVar = computed(() => !!oturumKullanici.value || oturumVar())

const bugun = ref(gunAnahtari(new Date()))
const gun = ref(bugun.value)
const ay = ref(bugun.value.slice(0, 7))
const ayGunu = ref('')

const yukleniyor = ref(false)
const hatalar = ref([])
const randevu = ref({ liste: [] })
const doz = ref({ liste: [] })
const ilaclar = ref([])
const gecmis = ref(null)
const asiTakvimleri = ref([]) // her çocuk için ayrı
const eriskin = ref(null)
const ulusal = ref(null)
const ulusalHata = ref('')
const kayanDozlar = ref([])
const cocuklar = ref([])
const kisiler = ref([])
const seciliKisi = ref(seciliHastaId())
const asiHasta = ref(null)

async function kisileriYukle() {
  try { kisiler.value = await erisilenHastalar() } catch { kisiler.value = [] }
  if (!seciliKisi.value) {
    const kendi = kisiler.value.find((h) => h.iliski === 'KENDISI')
    const ilk = kendi || kisiler.value[0]
    if (ilk) {
      seciliKisi.value = ilk.id
      hastaSec(ilk.id)
    }
  }
}

async function asilariYukle() {
  const hedef = seciliKisi.value || seciliHastaId() || undefined
  const ilk = await asiTakviminiGetir(hedef)
  if (ilk.kaynak === 'hata') return [ilk]
  asiHasta.value = ilk.hasta ?? kisiler.value.find((h) => h.id === String(hedef)) ?? null
  if (ilk.tur === 'ERISKIN') eriskin.value = ilk
  if (ilk.cocuklar?.length) cocuklar.value = ilk.cocuklar
  return [ilk].filter((a) => a.tur === 'COCUK' || a.kaynak === 'hata')
}
async function kisiSec(id) {
  seciliKisi.value = id
  if (id) hastaSec(id)
  await yenile()
}
async function yenile() {
  bugun.value = gunAnahtari(new Date())
  if (girisVar.value) {
    yukleniyor.value = true
    gecmis.value = null
    eriskin.value = null
    asiHasta.value = null
    await kisileriYukle()
    const [r, d, i, a] = await Promise.all([
      randevulariGetir(), bugunkuDozlar(),
      hastaIlaclari().then((y) => ({ liste: y.ilaclar ?? [] })).catch((e) => ({ kaynak: 'hata', neden: e.mesaj, liste: [] })),
      asilariYukle(),
    ])
    randevu.value = r
    doz.value = d
    ilaclar.value = i.liste
    asiTakvimleri.value = a
    hatalar.value = [r.kaynak === 'hata' && 'Randevular alınamadı.', (d.kaynak === 'hata' || i.kaynak === 'hata') && 'İlaç dozları alınamadı.',
      a.some((x) => x.kaynak === 'hata') && 'Aşı bilgisi alınamadı.'].filter(Boolean)
    yukleniyor.value = false
    if (gun.value < bugun.value || sekme.value === 'ay') gecmisYukle()
  } else {
    randevu.value = doz.value = { liste: [] }
    ilaclar.value = asiTakvimleri.value = []
  }
  if (!ulusal.value) {
    try {
      ulusal.value = await ulusalAsiTakvimiGetir()
      ulusalHata.value = ''
    } catch (e) { ulusalHata.value = e.mesaj || 'Ulusal aşı takvimi alınamadı.' }
  }
}
async function gecmisYukle() {
  if (gecmis.value) return
  const y = await dozGecmisi(90)
  if (y.kaynak === 'hata') hatalar.value = ['Geçmiş dozlar alınamadı.']
  else gecmis.value = y.liste
}
const gorunurse = () => { if (!document.hidden) yenile() }
onMounted(() => { yenile(); document.addEventListener('visibilitychange', gorunurse) })
onUnmounted(() => document.removeEventListener('visibilitychange', gorunurse))
watch(oturumKullanici, yenile)
watch(sekme, (s) => { if (girisVar.value && s === 'ay') gecmisYukle(); enYakinaGit() })
watch(gun, (g) => { if (girisVar.value && g < bugun.value) gecmisYukle() })
watch(yukleniyor, (y) => { if (!y) enYakinaGit() })

// --- Ortak satır yapısı ---
const randevuSatirlari = computed(() => [
  ...(randevu.value.liste ?? []).map((r) => ({
    id: `r-${r.id}`, tur: randevuTuru(r), tarih: r.tarih.slice(0, 10), saat: r.saat?.slice(0, 5) ?? '',
    baslik: r.doktor ?? r.brans ?? 'Randevu', alt: [r.doktor && r.brans, r.kurum].filter(Boolean).join(' · '),
    ek: [r.hasta, r.receteNo && `Reçete ${r.receteNo}`, r.not].filter(Boolean).join(' · '), durum: r.durum, randevu: r })),
  ...asiTakvimleri.value.flatMap((t) => (t.liste ?? []).map((a) => ({
    id: `a-${a.asiKaydiId}`, tur: 'asi', tarih: (a.uygulananTarih ?? a.planlananTarih).slice(0, 10), saat: '',
    baslik: `${a.asiAd}${a.dozEtiketi ? ` (${a.dozEtiketi})` : ''}`, alt: a.uygulananTarih ? 'Aşı yapıldı' : 'Planlanan aşı',
    ek: t.hasta?.adSoyad ?? '', durum: a.takipDurumu, asi: a, asiHastaId: t.hasta?.hastaId }))),
].sort((a, b) => (a.tarih + a.saat).localeCompare(b.tarih + b.saat)))

const kaydi = (d) => (d.kaydirmaDakika ?? 0) > 0
function dozSatirlariYap(g) {
  const liste = g === bugun.value ? doz.value.liste ?? []
    : g < bugun.value ? (gecmis.value ?? []).filter((d) => d.planlananZaman.slice(0, 10) === g)
    : gundekiDozlar(ilaclar.value, g)
  return liste.map((d) => ({
    id: `d-${d.dozId}`, tur: 'ilac', tarih: g, saat: saatYaz(d.planlananZaman), baslik: d.ilacAd,
    alt: [d.dozMetni ?? (d.dozMiktari && `${String(d.dozMiktari).replace('.', ',')} adet`), { AC: 'aç karnına', TOK: 'tok karnına' }[d.aclikTokluk]].filter(Boolean).join(' · '),
    ek: kaydi(d) && d.orijinalZaman ? `Asıl saati ${saatYaz(d.orijinalZaman)}, ${d.kaydirmaDakika} dk kaydı` : '', durum: d.durum, doz: d }))
}
const dozSatirlari = computed(() => dozSatirlariYap(gun.value))
const gunSatirlari = computed(() =>
  [...randevuSatirlari.value.filter((s) => s.tarih === gun.value), ...dozSatirlari.value].sort((a, b) => a.saat.localeCompare(b.saat)))
const gunSayilari = computed(() => ['ilac', 'doktor', 'asi'].map((t) => ({ t, n: gunSatirlari.value.filter((s) => s.tur === t).length })).filter((x) => x.n))

// --- Günlük: hafta şeridi ---
const tarihNesne = (g) => new Date(`${g}T00:00`)
const hafta = computed(() => {
  const pzt = gunEkle(gun.value, -((tarihNesne(gun.value).getDay() + 6) % 7))
  return Array.from({ length: 7 }, (_, i) => {
    const g = gunEkle(pzt, i)
    return { g, ad: tarihNesne(g).toLocaleDateString('tr-TR', { weekday: 'short' }), no: Number(g.slice(8)),
      turler: [...new Set(randevuSatirlari.value.filter((s) => s.tarih === g && s.durum !== 'IPTAL').map((s) => s.tur))] }
  })
})
const gunYazi = (g) => tarihNesne(g).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' })
const gunBasligi = computed(() => (gun.value === bugun.value ? `Bugün · ${gunYazi(gun.value)}` : gunYazi(gun.value)))
function enYakinaGit() {
  if (!girisVar.value || yukleniyor.value || sekme.value !== 'gun' || gunSatirlari.value.length) return
  const tarihler = [...new Set([
    ...randevuSatirlari.value.filter((s) => s.durum !== 'IPTAL').map((s) => s.tarih),
    ...((doz.value.liste ?? []).map((d) => d.planlananZaman.slice(0, 10))),
    ...ilaclar.value.flatMap((i) => {
      const gunler = []
      if (i.baslangicTarihi && i.bitisTarihi) {
        let g = i.baslangicTarihi > gun.value ? i.baslangicTarihi : gun.value
        if (g <= i.bitisTarihi) gunler.push(g)
      }
      return gunler
    }),
  ])].sort()
  const hedef = tarihler.find((t) => t >= gun.value) ?? tarihler.at(-1)
  if (hedef && hedef !== gun.value) gun.value = hedef
}

// --- Aylık ---
const aylikKayitlar = computed(() => randevuSatirlari.value.filter((s) => s.durum !== 'IPTAL'))
const aylikDozlar = computed(() => {
  const [y, a] = ay.value.split('-').map(Number)
  return Array.from({ length: new Date(y, a, 0).getDate() }, (_, i) => dozSatirlariYap(gunEkle(`${ay.value}-01`, i))).flat()
})
const ilacGunleri = computed(() => new Set(aylikDozlar.value.map((s) => s.tarih)))
// Ayın ilaçları: aynı ilaç tek satır, saatleri ve bu aydaki ilk-son günüyle.
const aylikIlaclar = computed(() => {
  const m = new Map()
  for (const s of aylikDozlar.value) {
    const k = m.get(s.baslik) ?? { ad: s.baslik, saatler: new Set(), ilk: s.tarih, son: s.tarih }
    // Kayan dozda ilacın asıl saati yazılır.
    k.saatler.add(kaydi(s.doz) && s.doz.orijinalZaman ? saatYaz(s.doz.orijinalZaman) : s.saat)
    k.son = s.tarih
    m.set(s.baslik, k)
  }
  return [...m.values()].map((k) => ({ ...k, saatler: [...k.saatler].sort() }))
})
const kisaGun = (g) => tarihNesne(g).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })
const aylikListe = computed(() => (ayGunu.value
  ? [...aylikKayitlar.value.filter((s) => s.tarih === ayGunu.value), ...aylikDozlar.value.filter((s) => s.tarih === ayGunu.value)].sort((a, b) => a.saat.localeCompare(b.saat))
  : aylikKayitlar.value.filter((s) => s.tarih.startsWith(ay.value))))
function guneGit(g) {
  gun.value = g
  sekme.value = 'gun'
  window.scrollTo({ top: 0 })
}

// --- Randevu ---
const form = ref('') // '' | 'doktor' | 'asi'
const mhrsAc = () => window.open(randevu.value.mhrsUrl ?? MHRS_ADRES, '_blank')
async function kaydedildi(r) {
  form.value = ''
  bildir('Randevu kaydedildi.')
  randevu.value = await randevulariGetir()
  gun.value = r.tarih.slice(0, 10)
  ay.value = r.tarih.slice(0, 7)
}
async function iptalEt(r) {
  if (!confirm(`${tarihYaz(r.tarih, true)} tarihli randevuyu iptal etmek istiyor musun?`)) return
  try {
    await randevuIptal(r.randevuId)
    bildir('Randevu iptal edildi.')
    randevu.value = await randevulariGetir()
  } catch { bildir('Randevu iptal edilemedi.', 'hata') }
}

// --- Doz ---
const dozIsaretlenebilir = (s) => s.doz && !s.doz.plan && s.tarih === bugun.value && doz.value.kaynak === 'sunucu' && ['BEKLIYOR', 'KACIRILDI'].includes(s.durum)
async function aldim(d) {
  try {
    const onceki = new Map((doz.value.liste ?? []).map((x) => [String(x.dozId), x.planlananZaman]))
    const c = await dozAlindi(d.dozId)
    doz.value = await bugunkuDozlar()
    kayanDozlar.value = (doz.value.liste ?? []).filter((x) => onceki.has(String(x.dozId)) && onceki.get(String(x.dozId)) !== x.planlananZaman)
    const saatler = kayanDozlar.value.map((x) => `${x.ilacAd} ${saatYaz(x.planlananZaman)}`).join(', ')
    bildir([c.mesaj ?? 'Doz alındı olarak işaretlendi.', saatler && `Yeni saatler: ${saatler}`].filter(Boolean).join(' '))
  } catch (e) { bildir(e.mesaj || 'Doz işaretlenemedi.', 'hata') }
}
async function ertele(d) {
  try {
    const c = await dozErtele(d.dozId, 15)
    bildir(c.mesaj ?? 'Doz 15 dakika ertelendi.')
    doz.value = await bugunkuDozlar()
  } catch (e) { bildir(e.mesaj || 'Doz ertelenemedi.', 'hata') }
}

// --- Aşı ---
async function asiIslem(s, geri) {
  try {
    await (geri ? asiGeriAl(s.asiHastaId, s.asi.asiKaydiId) : asiUygulandi(s.asiHastaId, s.asi.asiKaydiId, bugunYerel()))
    bildir(geri ? 'Aşı işareti geri alındı.' : 'Aşı uygulandı olarak işaretlendi.')
    asiTakvimleri.value = await asilariYukle()
  } catch (e) { bildir(e.mesaj || 'Aşı işareti değiştirilemedi.', 'hata') }
}
const ulusalDonemler = computed(() => (ulusal.value?.donemler ?? []).map((d) => ({
  ay: d.ay, etiket: d.etiket,
  asilar: (ulusal.value.tablo ?? []).filter((s) => s.ay === d.ay).map((s) => `${s.ad} (${s.etiket})`),
})).filter((d) => d.asilar.length))
const eriskinOneri = computed(() => {
  const o = eriskin.value?.oneriler
  return o ? [['Sağlıklı erişkin', o.saglikliEriskin], ['65 yaş ve üzeri', o.yas65VeUzeri], ['Gebeler', o.gebeler], ['Risk grubu', o.riskGrubu]].filter(([, l]) => l?.length) : []
})
const seciliYas = computed(() => {
  const hasta = asiHasta.value
  if (hasta?.yas != null) return Number(hasta.yas)
  const kisi = kisiler.value.find((h) => h.id === String(seciliKisi.value))
  return kisi?.yas != null ? Number(kisi.yas) : null
})
const cocukMu = computed(() => (seciliYas.value != null ? seciliYas.value < 18 : asiTakvimleri.value.some((t) => t.tur === 'COCUK')))
const asiOneriBaslik = computed(() => {
  const ad = asiHasta.value?.adSoyad || kisiler.value.find((h) => h.id === String(seciliKisi.value))?.ad || 'Seçilen kişi'
  if (cocukMu.value) return `${ad} için çocuk aşı takvimi`
  return `${ad} için erişkin aşı önerisi`
})
const cocukOnerilen = computed(() => {
  const liste = asiTakvimleri.value.flatMap((t) => (t.liste ?? []).map((a) => ({ ...a, kisi: t.hasta?.adSoyad })))
  const acil = liste.filter((a) => ['GECIKTI', 'YAKLASIYOR'].includes(a.takipDurumu))
    .sort((a, b) => (a.takipDurumu === 'GECIKTI' ? 0 : 1) - (b.takipDurumu === 'GECIKTI' ? 0 : 1))
  return (acil.length ? acil : liste.filter((a) => a.takipDurumu === 'PLANLANDI')).slice(0, 8)
})
</script>

<template>
  <div class="space-y-4">
  <SekmeGrubu v-model="sekme" :sekmeler="sekmeler" />

  <KilitKatman v-if="!girisVar" baslik="Takvimin kilitli" mesaj="İlaç saatlerini, doktor ve aşı randevularını görmek için giriş yap.">
    <div class="rounded-2xl bg-yuzey p-4 shadow-sm">
      <div class="mb-3 h-6 w-40 rounded bg-zemin" />
      <div class="grid grid-cols-7 gap-1"><div v-for="n in 28" :key="n" class="h-8 rounded-lg bg-zemin" /></div>
    </div>
    <div class="rounded-2xl bg-yuzey p-4 shadow-sm"><div class="h-4 w-32 rounded bg-zemin" /><div class="mt-3 h-12 rounded-xl bg-zemin" /></div>
  </KilitKatman>

  <template v-else>
  <p v-for="h in hatalar" :key="h" class="rounded-xl bg-hata-acik px-4 py-2 text-sm text-hata" role="alert">{{ h }}</p>

  <DerinKutu v-if="kisiler.length" class="liste-tasar" ikon="kisi" baslik="Kişi seç" alt-baslik="Aşı önerisi seçilen kişinin yaşına göre gelir">
    <select :value="seciliKisi" class="w-full rounded-xl border border-cizgi bg-yuzey px-3 py-2.5 text-metin" @change="kisiSec($event.target.value)">
      <option v-for="h in kisiler" :key="h.id" :value="h.id">{{ h.iliski === 'KENDISI' ? `Kendim · ${h.ad}` : h.ad }}{{ h.yas != null ? ` · ${h.yas} yaş` : '' }}</option>
    </select>
  </DerinKutu>

  <DerinKutu v-if="asiHasta || eriskinOneri.length || cocukOnerilen.length" ikon="asi" :baslik="asiOneriBaslik" :alt-baslik="seciliYas != null ? `${seciliYas} yaş · ${cocukMu ? 'çocuk takvimi' : 'erişkin önerileri'}` : ''">
    <template v-if="cocukMu">
      <p class="mb-2 inline-flex rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-medium">Çocuk aşı takvimi</p>
      <ul v-if="cocukOnerilen.length" class="space-y-2 text-sm">
        <li v-for="a in cocukOnerilen" :key="a.asiKaydiId" class="derin-ic px-3 py-2">
          {{ a.asiAd }}{{ a.dozEtiketi ? ` (${a.dozEtiketi})` : '' }} · {{ a.takipDurumu === 'GECIKTI' ? 'gecikti' : a.takipDurumu === 'YAKLASIYOR' ? 'yaklaşıyor' : 'planlandı' }}
        </li>
      </ul>
      <p v-else class="text-sm">Bu çocuk için bekleyen aşı görünmüyor.</p>
    </template>
    <template v-else>
      <p class="mb-2 inline-flex rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-medium">Erişkin aşı önerileri</p>
      <ul v-if="eriskinOneri.length" class="space-y-2 text-sm">
        <li v-for="[ad, liste] in eriskinOneri" :key="ad" class="derin-ic px-3 py-2">{{ ad }}: {{ liste.join(', ') }}</li>
      </ul>
      <p v-else class="text-sm">Erişkin aşı önerisi yükleniyor…</p>
      <p v-if="eriskin?.oneriler?.not" class="mt-2 text-xs text-white/85">{{ eriskin.oneriler.not }}</p>
    </template>
  </DerinKutu>

  <template v-if="sekme === 'gun'">
    <section class="derin-kutu p-3" aria-label="Gün seç">
      <div class="mb-2 flex items-center justify-between">
        <button type="button" class="flex h-11 w-11 items-center justify-center rounded-xl active:bg-white/20" aria-label="Önceki hafta" @click="gun = gunEkle(gun, -7)"><Ikon ad="geri" :boyut="20" /></button>
        <div class="text-center">
          <p class="font-semibold capitalize">{{ tarihNesne(gun).toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' }) }}</p>
          <button v-if="gun !== bugun" type="button" class="px-3 py-1 text-xs underline" @click="gun = bugun">Bugüne dön</button>
        </div>
        <button type="button" class="flex h-11 w-11 rotate-180 items-center justify-center rounded-xl active:bg-white/20" aria-label="Sonraki hafta" @click="gun = gunEkle(gun, 7)"><Ikon ad="geri" :boyut="20" /></button>
      </div>
      <div class="grid grid-cols-7 gap-1">
        <button v-for="h in hafta" :key="h.g" type="button" :aria-pressed="h.g === gun" :aria-label="gunYazi(h.g)"
          class="flex min-h-16 flex-col items-center justify-center rounded-xl text-xs" :class="h.g === gun ? 'bg-white text-[#b81b36]' : h.g === bugun ? 'bg-white/25' : 'active:bg-white/20'"
          @click="gun = h.g">
          <span>{{ h.ad }}</span><span class="text-lg font-bold leading-tight">{{ h.no }}</span>
          <span class="flex h-2 gap-0.5"><span v-for="t in h.turler" :key="t" class="h-2 w-2 rounded-full ring-1 ring-white" :style="{ background: TUR[t].renk }" /></span>
        </button>
      </div>
    </section>

    <Kart :baslik="gunBasligi">
      <div v-if="gunSayilari.length" class="mb-2 flex flex-wrap gap-2">
        <span v-for="x in gunSayilari" :key="x.t" class="rounded-full px-2.5 py-1 text-xs font-medium text-white" :style="{ background: TUR[x.t].renk }">{{ x.n }} {{ { ilac: 'ilaç dozu', doktor: 'doktor randevusu', asi: 'aşı' }[x.t] }}</span>
      </div>
      <p v-if="yukleniyor && !gunSatirlari.length" class="py-6 text-center text-sm text-soluk">Yükleniyor…</p>
      <ul v-else-if="gunSatirlari.length" class="space-y-2">
        <li v-for="s in gunSatirlari" :key="s.id" class="rounded-xl border border-cizgi border-l-4 p-3" :style="{ borderLeftColor: TUR[s.tur].renk }">
          <div class="flex items-start gap-3">
            <div class="w-12 shrink-0 pt-0.5 text-center">
              <Ikon :ad="TUR[s.tur].ikon" :boyut="22" class="mx-auto" :class="{ ilac: 'text-ana', doktor: 'text-eriskin', asi: 'text-cocuk' }[s.tur]" />
              <p class="mt-1 text-sm font-bold tabular-nums">{{ s.saat || 'Gün içi' }}</p>
            </div>
            <div class="min-w-0 flex-1">
              <p class="font-medium leading-snug">{{ s.baslik }}</p>
              <p v-if="s.alt" class="text-sm text-soluk">{{ s.alt }}</p>
              <p v-if="s.ek" class="text-xs text-soluk">{{ s.ek }}</p>
              <div class="mt-1.5 flex flex-wrap items-center gap-2">
                <Rozet :durum="s.durum" />
                <button v-if="s.randevu?.iptalEdilebilir && randevu.kaynak === 'sunucu'" type="button" class="min-h-9 px-2 text-sm font-medium text-hata" @click="iptalEt(s.randevu)">İptal et</button>
                <Buton v-if="s.asi && s.durum !== 'YAPILDI'" tur="ikincil" class="!px-3 !py-1.5 text-xs" @click="asiIslem(s, false)">Yapıldı</Buton>
                <button v-else-if="s.asi" type="button" class="min-h-9 px-2 text-sm font-medium text-ana" @click="asiIslem(s, true)">Geri al</button>
              </div>
              <div v-if="dozIsaretlenebilir(s)" class="mt-2 flex gap-2">
                <Buton class="min-h-10 flex-1 !px-2" @click="aldim(s.doz)">Aldım</Buton>
                <Buton v-if="s.durum === 'BEKLIYOR'" tur="ikincil" class="min-h-10 flex-1 !px-2" @click="ertele(s.doz)">15 dk ertele</Buton>
              </div>
            </div>
          </div>
        </li>
      </ul>
      <BosDurum v-else mesaj="Bu gün için ilaç, doktor veya aşı kaydı yok." />
    </Kart>

    <Kart v-if="gun === bugun && kayanDozlar.length" baslik="Kaydırılan sonraki saatler" alt-baslik="Geç alımdan sonra güvenli aralığa göre güncellenen dozlar">
      <ul class="divide-y divide-cizgi text-sm">
        <li v-for="d in kayanDozlar" :key="d.dozId" class="py-2">
          <p class="font-medium">{{ d.ilacAd }}</p>
          <p class="text-soluk">{{ saatYaz(d.planlananZaman) }}<template v-if="d.orijinalZaman"> · asıl {{ saatYaz(d.orijinalZaman) }}</template><template v-if="d.kaydirmaDakika"> · +{{ d.kaydirmaDakika }} dk</template></p>
        </li>
      </ul>
    </Kart>
  </template>

  <template v-else>
    <Kart><AylikTakvim v-model="ayGunu" v-model:ay="ay" :kayitlar="aylikKayitlar" :ilac-gunleri="ilacGunleri" /></Kart>
    <Kart v-if="!ayGunu" baslik="Bu ayın ilaçları" alt-baslik="O günün dozları için takvimde güne dokun">
      <ul v-if="aylikIlaclar.length" class="space-y-2">
        <li v-for="i in aylikIlaclar" :key="i.ad" class="flex items-start gap-3 rounded-xl border border-cizgi p-2.5">
          <span class="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-white" :style="{ background: TUR.ilac.renk }"><Ikon ad="hap" :boyut="24" /></span>
          <span class="min-w-0 flex-1">
            <span class="block break-words font-medium leading-snug">{{ i.ad }}</span>
            <span class="mt-1 flex flex-wrap gap-1.5"><span v-for="s in i.saatler" :key="s" class="rounded-lg bg-ana-acik px-2 py-0.5 text-xs font-semibold tabular-nums text-ana">{{ s }}</span></span>
            <span class="mt-1 block text-xs text-soluk">{{ i.ilk === i.son ? kisaGun(i.ilk) : `${kisaGun(i.ilk)} – ${kisaGun(i.son)}` }}</span>
          </span>
        </li>
      </ul>
      <p v-else class="py-4 text-center text-sm text-soluk">{{ yukleniyor ? 'Yükleniyor…' : 'Bu ay ilaç yok.' }}</p>
    </Kart>
    <Kart :baslik="ayGunu ? gunYazi(ayGunu) : 'Bu ayın randevuları'">
      <ul v-if="aylikListe.length" class="space-y-2">
        <li v-for="s in aylikListe" :key="s.id">
          <button type="button" class="flex w-full items-center gap-3 rounded-xl border border-cizgi p-2.5 text-left active:bg-zemin" @click="guneGit(s.tarih)">
            <span class="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl text-white" :style="{ background: TUR[s.tur].renk }">
              <span class="text-lg font-bold leading-none">{{ Number(s.tarih.slice(8)) }}</span>
              <span class="text-[11px]">{{ tarihNesne(s.tarih).toLocaleDateString('tr-TR', { month: 'short' }) }}</span>
            </span>
            <span class="min-w-0 flex-1">
              <span class="block text-xs text-soluk">{{ TUR[s.tur].ad }}{{ s.saat ? ` · ${s.saat}` : '' }}</span>
              <span class="block font-medium leading-snug">{{ s.baslik }}</span>
              <span v-if="s.ek || s.alt" class="block truncate text-xs text-soluk">{{ s.asi ? s.ek : [s.alt, s.ek].filter(Boolean).join(' · ') }}</span>
            </span>
            <Rozet v-if="s.doz" :durum="s.durum" />
            <span class="text-soluk" aria-hidden="true">›</span>
          </button>
        </li>
      </ul>
      <p v-else class="py-4 text-center text-sm text-soluk">{{ ayGunu ? 'Bu gün için ilaç, doktor veya aşı kaydı yok.' : 'Bu ay doktor veya aşı randevusu yok.' }}</p>
    </Kart>
  </template>

  <Kart v-if="form" :baslik="form === 'asi' ? 'Aşı randevusu kaydet' : 'Doktor randevusu kaydet'">
    <RandevuFormu :key="form" :varsayilan-tarih="sekme === 'gun' ? gun : ayGunu || bugun" :varsayilan-brans="form === 'asi' ? 'Aşı' : ''" @kaydedildi="kaydedildi" @kapat="form = ''" />
  </Kart>
  <template v-else>
    <div class="grid grid-cols-2 gap-2">
      <button type="button" class="min-h-12 rounded-xl px-2 text-sm font-semibold text-white" :style="{ background: TUR.doktor.renk }" @click="form = 'doktor'">+ Doktor randevusu</button>
      <button type="button" class="min-h-12 rounded-xl px-2 text-sm font-semibold text-white" :style="{ background: TUR.asi.renk }" @click="form = 'asi'">+ Aşı randevusu</button>
    </div>
    <Buton tur="ikincil" tam-genislik @click="mhrsAc">MHRS'den randevu al</Buton>
  </template>
  </template>

  <AcilirKutu ikon="asi" baslik="Aşı bilgileri" :alt-baslik="cocukMu ? 'Ulusal çocukluk dönemi takvimi' : 'Kaynak takvim ve erişkin önerileri'">
    <div class="space-y-3">
      <Kart v-if="!cocukMu && eriskinOneri.length" baslik="Erişkin aşı önerileri" :alt-baslik="eriskin?.hasta?.adSoyad">
        <ul class="space-y-2 text-sm">
          <li v-for="[ad, liste] in eriskinOneri" :key="ad" class="rounded-xl bg-eriskin-acik/70 px-3 py-2">{{ ad }}: {{ liste.join(', ') }}</li>
        </ul>
        <p v-if="eriskin?.oneriler?.not" class="mt-2 text-xs text-soluk">{{ eriskin.oneriler.not }}</p>
      </Kart>
      <Kart v-if="cocukMu" baslik="Ulusal aşı takvimi" :alt-baslik="ulusal ? `${ulusal.kaynak} · ${ulusal.surum} · güncelleme ${ulusal.guncellemeTarihi}` : 'Çocukluk dönemi'">
        <p v-if="ulusalHata" class="text-sm text-hata">{{ ulusalHata }}</p>
        <ul v-else-if="ulusalDonemler.length" class="space-y-2 text-sm">
          <li v-for="d in ulusalDonemler" :key="d.ay" class="rounded-xl bg-cocuk-acik/60 px-3 py-2">
            <p class="font-medium text-cocuk">{{ d.etiket }}</p><p class="text-soluk">{{ d.asilar.join(', ') }}</p>
          </li>
        </ul>
        <p v-else class="text-sm text-soluk">Yükleniyor…</p>
        <ul v-if="ulusal?.kisaltmalar" class="mt-3 space-y-1 text-xs text-soluk">
          <li v-for="(aciklama, kod) in ulusal.kisaltmalar" :key="kod">{{ kod }}: {{ aciklama }}</li>
        </ul>
      </Kart>
    </div>
  </AcilirKutu>
  </div>
</template>
