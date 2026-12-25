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
import KilitKatman from '../components/KilitKatman.vue'
import { randevulariGetir, randevuIptal, MHRS_ADRES } from '../api/randevu'
import { asiGeriAl, asiTakviminiGetir, asiUygulandi, ulusalAsiTakvimiGetir } from '../api/asi'
import { bugunkuDozlar, dozAlindi, dozErtele } from '../api/doz'
import { bugunYerel, hastaIdBul, hastaSec, oturumKullanici, oturumVar } from '../api/istemci'
import { tarihYaz } from '../veri/ornek'

const sekme = ref('randevu')
const sekmeler = [
  { deger: 'randevu', etiket: 'Randevu' },
  { deger: 'doz', etiket: 'İlaç Dozu' },
  { deger: 'asi', etiket: 'Aşı' },
]
const girisVar = computed(() => !!oturumKullanici.value || oturumVar())
const kisiselKilit = computed(() => !girisVar.value && sekme.value !== 'asi')

const bos = { kaynak: 'yukleniyor', liste: [] }
const randevu = ref(bos)
const asi = ref(bos)
const doz = ref(bos)
const ulusalTakvim = ref(null)
const ulusalHata = ref('')
const kaydirilanSaatler = ref([])
const seciliCocuk = ref('')
const yenile = async () => {
  if (girisVar.value) {
    ;[randevu.value, asi.value, doz.value] = await Promise.all([randevulariGetir(), asiTakviminiGetir(seciliCocuk.value || undefined), bugunkuDozlar()])
    if (!seciliCocuk.value && asi.value.hasta?.hastaId) seciliCocuk.value = String(asi.value.hasta.hastaId)
  } else {
    randevu.value = { kaynak: 'kilit', liste: [] }
    asi.value = { kaynak: 'kilit', liste: [], ozet: {} }
    doz.value = { kaynak: 'kilit', liste: [] }
  }
  try {
    ulusalTakvim.value = await ulusalAsiTakvimiGetir()
    ulusalHata.value = ''
  } catch (e) {
    ulusalTakvim.value = null
    ulusalHata.value = e.mesaj || 'Ulusal aşı takvimi alınamadı.'
  }
}
async function cocukSec(id) {
  seciliCocuk.value = id
  if (id) hastaSec(id)
  asi.value = await asiTakviminiGetir(id || undefined)
}
onMounted(yenile)
watch(oturumKullanici, yenile)

const gunAnahtari = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const seciliGun = ref(gunAnahtari(new Date()))
const saatYaz = (t) => (t ? new Date(t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : '')
const kaydirildiMi = (d) =>
  (d?.kaydirmaDakika ?? 0) > 0
  || (!!d?.orijinalZaman && !!d?.planlananZaman && d.orijinalZaman.slice(0, 16) !== d.planlananZaman.slice(0, 16))
const dozIsaretlenebilir = (durum) => durum === 'BEKLIYOR' || durum === 'KACIRILDI'
const satirSinif = (durum) => {
  if (['KACIRILDI', 'GECIKTI', 'IPTAL'].includes(durum)) return 'rounded-xl bg-hata-acik px-2'
  if (['GEC_ALINDI', 'YAKLASIYOR'].includes(durum)) return 'rounded-xl bg-uyari-acik px-2'
  return ''
}
const ikonKutu = (durum) => {
  if (['KACIRILDI', 'GECIKTI', 'IPTAL'].includes(durum)) return 'bg-hata text-white'
  if (['GEC_ALINDI', 'YAKLASIYOR'].includes(durum)) return 'bg-uyari-acik text-uyari'
  if (sekme.value === 'asi') return 'bg-cocuk-acik text-cocuk'
  return 'bg-ana-acik text-ana'
}
const ulusalDonemler = computed(() => {
  const t = ulusalTakvim.value
  if (!t?.tablo?.length) return []
  return (t.donemler ?? []).map((d) => ({
    ay: d.ay,
    etiket: d.etiket,
    asilar: t.tablo.filter((s) => s.ay === d.ay).map((s) => `${s.ad} (${s.etiket})`),
  })).filter((d) => d.asilar.length)
})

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
      alt: [
        saatYaz(d.planlananZaman),
        kaydirildiMi(d) && d.orijinalZaman && `asıl ${saatYaz(d.orijinalZaman)}`,
        kaydirildiMi(d) && d.kaydirmaDakika ? `+${d.kaydirmaDakika} dk kaydı` : (kaydirildiMi(d) ? 'kaydırıldı' : ''),
        d.dozMiktari && `${d.dozMiktari} adet`,
        d.aclikTokluk && d.aclikTokluk.toLowerCase(),
      ].filter(Boolean).join(' · '),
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
    const onceki = new Map((doz.value.liste ?? []).map((x) => [String(x.dozId), x.planlananZaman]))
    const c = await dozAlindi(d.dozId)
    doz.value = await bugunkuDozlar()
    const kayan = (doz.value.liste ?? []).filter((x) => {
      const eski = onceki.get(String(x.dozId))
      return eski && x.planlananZaman && eski !== x.planlananZaman
    })
    kaydirilanSaatler.value = kayan
    if ((c.kaydirilan ?? 0) > 0) {
      const saatler = kayan.map((x) => `${x.ilacAd} ${saatYaz(x.planlananZaman)}`).join(', ')
      bildirim.value = [c.mesaj, saatler && `Yeni saatler: ${saatler}`].filter(Boolean).join(' ')
        || `${c.kaydirilan} sonraki doz kaydırıldı.`
    } else {
      bildirim.value = c.mesaj ?? 'Doz alındı olarak işaretlendi.'
    }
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
    await asiUygulandi(id, a.asiKaydiId, bugunYerel())
    bildirim.value = 'Aşı uygulandı olarak işaretlendi.'
    asi.value = await asiTakviminiGetir(id)
  } catch (e) {
    bildirim.value = e.mesaj || 'Aşı işaretlenemedi.'
  }
}
async function asiGeri(a) {
  try {
    const id = asi.value.hasta?.hastaId ?? await hastaIdBul()
    await asiGeriAl(id, a.asiKaydiId)
    bildirim.value = 'Aşı işareti geri alındı.'
    asi.value = await asiTakviminiGetir(id)
  } catch (e) {
    bildirim.value = e.mesaj || 'Aşı geri alınamadı.'
  }
}

const altNot = computed(() => {
  if (kisiselKilit.value) return ''
  const v = aktifVeri.value
  if (v.kaynak === 'yukleniyor') return 'Yükleniyor…'
  if (v.kaynak === 'kilit') return ''
  if (v.kaynak === 'hata') return v.neden || 'Veriler alınamadı.'
  if (sekme.value === 'asi' && v.hasta) return `${v.hasta.adSoyad} için aşı takvimi`
  if (sekme.value === 'asi' && !girisVar.value) return 'Ulusal takvim herkese açıktır. Kişisel aşı takibi için giriş yap.'
  return 'Veriler sunucudan geliyor.'
})
</script>

<template>
  <SekmeGrubu v-model="sekme" :sekmeler="sekmeler" />

  <KilitKatman v-if="kisiselKilit"
    :baslik="sekme === 'doz' ? 'İlaç dozu kilitli' : 'Randevu takvimi kilitli'"
    :mesaj="sekme === 'doz' ? 'Bugünün dozlarını görüntülemek için giriş yap.' : 'Randevularını görüntülemek için giriş yap.'">
    <div class="rounded-2xl bg-yuzey p-4 shadow-sm">
      <div class="mb-3 h-6 w-40 rounded bg-zemin" />
      <div class="grid grid-cols-7 gap-1">
        <div v-for="n in 28" :key="n" class="h-8 rounded-lg bg-zemin" />
      </div>
    </div>
    <div class="rounded-2xl bg-yuzey p-4 shadow-sm">
      <div class="h-4 w-32 rounded bg-zemin" />
      <div class="mt-3 h-12 rounded-xl bg-zemin" />
      <div class="mt-2 h-12 rounded-xl bg-hata-acik" />
    </div>
  </KilitKatman>

  <template v-else>
  <p v-if="bildirim" class="rounded-xl bg-ana-acik px-4 py-2 text-sm text-ana-koyu" @click="bildirim = ''">{{ bildirim }}</p>
  <p v-if="aktifVeri.kaynak === 'hata'" class="text-sm text-hata">{{ aktifVeri.neden }}</p>

  <Kart v-if="sekme === 'asi' && asi.cocuklar?.length" baslik="Çocuk seç">
    <select :value="seciliCocuk" class="w-full rounded-xl border border-cizgi bg-yuzey px-3 py-2.5" @change="cocukSec($event.target.value)">
      <option v-for="c in asi.cocuklar" :key="c.hastaId" :value="String(c.hastaId)">{{ c.adSoyad }}</option>
    </select>
  </Kart>

  <Kart v-if="sekme === 'asi'" baslik="Ulusal aşı takvimi"
    :alt-baslik="ulusalTakvim ? `${ulusalTakvim.kaynak} · ${ulusalTakvim.surum} · güncelleme ${ulusalTakvim.guncellemeTarihi}` : 'Bilgi amaçlı 2026 çocukluk dönemi takvimi'"
    class="border-l-4 border-cocuk">
    <p class="mb-3 inline-flex rounded-full bg-cocuk-acik px-2.5 py-0.5 text-xs font-medium text-cocuk">Çocuk aşıları</p>
    <p v-if="ulusalHata" class="text-sm text-hata">{{ ulusalHata }}</p>
    <ul v-else-if="ulusalDonemler.length" class="space-y-2 text-sm">
      <li v-for="d in ulusalDonemler" :key="d.ay" class="rounded-xl bg-cocuk-acik/60 px-3 py-2">
        <p class="font-medium text-cocuk">{{ d.etiket }}</p>
        <p class="text-soluk">{{ d.asilar.join(', ') }}</p>
      </li>
    </ul>
    <p v-else class="text-sm text-soluk">Ulusal takvim yükleniyor…</p>
    <ul v-if="ulusalTakvim?.kisaltmalar" class="mt-3 space-y-1 text-xs text-soluk">
      <li v-for="(aciklama, kod) in ulusalTakvim.kisaltmalar" :key="kod">{{ kod }}: {{ aciklama }}</li>
    </ul>
  </Kart>

  <KilitKatman v-if="sekme === 'asi' && !girisVar"
    baslik="Kişisel aşı takibi kilitli"
    mesaj="Çocuk veya erişkin aşı durumunu görüntülemek için giriş yap.">
    <div class="rounded-2xl bg-yuzey p-4 shadow-sm">
      <div class="h-4 w-36 rounded bg-cocuk-acik" />
      <div class="mt-3 h-10 rounded-xl bg-zemin" />
      <div class="mt-2 h-10 rounded-xl bg-hata-acik" />
    </div>
  </KilitKatman>

  <Kart v-else-if="sekme === 'asi' && asi.tur === 'ERISKIN'" baslik="Erişkin aşı önerileri" :alt-baslik="asi.hasta?.adSoyad"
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

  <Kart v-else-if="sekme === 'asi' && asi.tur === 'YOK'">
    <BosDurum ikon="asi" mesaj="Takip ettiğin bir çocuk yok. Çocuk aşı takvimi 18 yaş altı için tutulur." />
  </Kart>

  <template v-else-if="girisVar || sekme !== 'asi'">
    <Kart v-if="takvimli">
      <AyTakvimi :key="sekme + aktifVeri.kaynak" v-model="seciliGun" :kayitlar="satirlar" />
    </Kart>

    <Kart :baslik="takvimli ? seciliGunYazi : 'Bugünün dozları'"
      :class="sekme === 'asi' ? 'border-l-4 border-cocuk' : ''">
      <p v-if="sekme === 'asi'" class="mb-2 inline-flex rounded-full bg-cocuk-acik px-2.5 py-0.5 text-xs font-medium text-cocuk">Çocuk aşıları</p>
      <ul v-if="gosterilen.length" class="divide-y divide-cizgi">
        <li v-for="s in gosterilen" :key="s.id" class="flex items-center gap-3 py-3" :class="satirSinif(s.durum)">
          <div class="rounded-xl p-2" :class="ikonKutu(s.durum)"><Ikon :ad="s.ikon" :boyut="20" /></div>
          <div class="min-w-0 flex-1">
            <p class="truncate font-medium">{{ s.baslik }}</p>
            <p class="text-sm text-soluk">{{ s.alt }}</p>
            <p v-if="s.ek" class="text-xs text-soluk">{{ s.ek }}</p>
            <button v-if="sekme === 'randevu' && s.kayit.iptalEdilebilir && randevu.kaynak === 'sunucu'"
              type="button" class="mt-1 text-xs font-medium text-hata" @click="iptalEt(s.kayit)">İptal et</button>
          </div>
          <div class="flex flex-col items-end gap-1">
            <Rozet :durum="s.durum" />
            <div v-if="sekme === 'doz' && dozIsaretlenebilir(s.durum) && doz.kaynak === 'sunucu'" class="flex flex-col items-end gap-1">
              <Buton tur="ikincil" class="!px-3 !py-1 text-xs" @click="aldim(s.kayit)">Aldım</Buton>
              <button v-if="s.durum === 'BEKLIYOR'" type="button" class="text-xs font-medium text-ana" @click="ertele(s.kayit)">Ertele 15 dk</button>
            </div>
            <Buton v-if="sekme === 'asi' && s.durum !== 'YAPILDI' && asi.kaynak === 'sunucu'"
              tur="ikincil" class="!px-3 !py-1 text-xs" @click="asiYapildi(s.kayit)">Yapıldı</Buton>
            <button v-if="sekme === 'asi' && s.durum === 'YAPILDI' && asi.kaynak === 'sunucu'"
              type="button" class="text-xs font-medium text-ana" @click="asiGeri(s.kayit)">Geri al</button>
          </div>
        </li>
      </ul>
      <BosDurum v-else :ikon="sekme === 'doz' ? 'hap' : 'takvim'"
        :mesaj="sekme === 'asi' ? 'Bu gün için planlı aşı yok.' : sekme === 'doz' ? 'Bugün için doz yok.' : 'Bu gün için randevu yok.'" />
    </Kart>
    <Kart v-if="sekme === 'doz' && kaydirilanSaatler.length" baslik="Kaydırılan sonraki saatler"
      alt-baslik="Geç alımdan sonra güvenli aralığa göre güncellenen dozlar">
      <ul class="divide-y divide-cizgi text-sm">
        <li v-for="d in kaydirilanSaatler" :key="d.dozId" class="py-2">
          <p class="font-medium">{{ d.ilacAd }}</p>
          <p class="text-soluk">
            {{ saatYaz(d.planlananZaman) }}
            <span v-if="d.orijinalZaman"> · asıl {{ saatYaz(d.orijinalZaman) }}</span>
            <span v-if="d.kaydirmaDakika"> · +{{ d.kaydirmaDakika }} dk</span>
          </p>
        </li>
      </ul>
    </Kart>
  </template>

  <template v-if="sekme === 'randevu'">
    <Kart v-if="formAcik && oturumVar()" baslik="Randevumu kaydet">
      <RandevuFormu :varsayilan-tarih="seciliGun" @kaydedildi="kaydedildi" @kapat="formAcik = false" />
    </Kart>
    <div v-else-if="oturumVar()" class="grid grid-cols-2 gap-2">
      <Buton tur="ikincil" @click="mhrsAc">MHRS'den al</Buton>
      <Buton @click="formAcik = true"><Ikon ad="arti" :boyut="18" /> Randevumu ekle</Buton>
    </div>
  </template>

  <p v-if="altNot" class="text-center text-xs text-soluk">{{ altNot }}</p>
  </template>
</template>
