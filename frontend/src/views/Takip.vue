<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import Kart from '../components/Kart.vue'
import DerinKutu from '../components/DerinKutu.vue'
import Rozet from '../components/Rozet.vue'
import Buton from '../components/Buton.vue'
import BosDurum from '../components/BosDurum.vue'
import SekmeGrubu from '../components/SekmeGrubu.vue'
import KilitKatman from '../components/KilitKatman.vue'
import AnalizKart from '../components/AnalizKart.vue'
import OlcumOzeti from '../components/OlcumOzeti.vue'
import AcilirKutu from '../components/AcilirKutu.vue'
import Ilaclarim from '../components/Ilaclarim.vue'
import { aktifKullanici, erisilenHastalar, hastaSec, oturumKullanici, oturumVar, seciliHastaId, vitalYazabilir } from '../api/istemci'
import { bildir } from '../yardimci/anlik'
import { bildirimOkundu, bildirimler, bildirimleriOkundu, doktorHastalari, kontrolGuncelle, raporUzat, raporluIlaclar, vitalKaydet, vitaller } from '../api/takip'
import { dozAlindi } from '../api/doz'
import { hastaIlaclari, onayModuKaydet, yakinDurum, yakinEkle, yakinGuncelle, yakinHastalarim, yakinKaldir, yakinlar } from '../api/yakin'
import { tarihYaz } from '../veri/ornek'
import { olcumAnalizi, raporluIlacAnalizi } from '../yardimci/analiz'
import { bugunDosya, pdfKaydet } from '../yardimci/pdf'

const kullanici = computed(() => oturumKullanici.value)
const girisVar = computed(() => !!oturumKullanici.value || oturumVar())
const rota = useRoute()
const ilkSekme = (rol) => (rol === 'DOKTOR' ? 'doktor' : rol === 'YAKIN' ? 'yakin' : 'vital')
const SEKME_ADLARI = ['ilac', 'vital', 'rapor', 'bildirim', 'yakin']
const sekme = ref(SEKME_ADLARI.includes(rota.query.sekme) ? rota.query.sekme : ilkSekme(aktifKullanici()?.rol))
// Sayfa açıkken gelen bağlantı da (ör. bildirimden) sekmeyi değiştirir.
watch(() => rota.fullPath, () => { if (rota.path === '/takip' && SEKME_ADLARI.includes(rota.query.sekme)) sekme.value = rota.query.sekme })
const sekmeler = computed(() => {
  const liste = [
    { deger: 'ilac', etiket: 'İlaç' },
    { deger: 'vital', etiket: 'Ölçüm' },
    { deger: 'rapor', etiket: 'Rapor' },
    { deger: 'bildirim', etiket: 'Bildirim' },
    { deger: 'yakin', etiket: 'Yakın' },
  ]
  if (kullanici.value?.rol === 'DOKTOR') liste.unshift({ deger: 'doktor', etiket: 'Panel' })
  return liste
})

const yukleniyor = ref(false)
const hata = ref('')
const vital = ref(null)
const rapor = ref(null)
const kutu = ref(null)
const yakinOzet = ref(null)
const yakinListe = ref(null)
const doktor = ref(null)
const yakinHastaListe = ref([])
const seciliHasta = ref(seciliHastaId())
const form = ref({ tur: 'NABIZ', deger: '', kaynak: 'MANUEL', notlar: '' })
const kontrolTarih = ref({})
const uzatForm = ref({})
const yakinForm = ref({ eposta: '', iliski: 'DIGER', onayYetkisi: false, ilacEklemeYetkisi: false })
const ilacListe = ref(null)
const pdfYukleniyor = ref(false)
const ILISKILER = ['ES', 'EBEVEYN', 'COCUK', 'KARDES', 'BAKICI', 'DIGER']
const ONAY_MODLARI = ['HASTA', 'YAKIN', 'ORTAK', 'KRITIKTE_YAKIN']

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
  if (!girisVar.value) return
  yukleniyor.value = true
  seciliHasta.value = seciliHastaId()
  try {
    const isler = [
      vitaller(30).then((v) => { vital.value = v }),
      raporluIlaclar().then((v) => { rapor.value = v }),
      bildirimler().then((v) => { kutu.value = v }),
      yakinDurum(7).then((v) => { yakinOzet.value = v }).catch(() => { yakinOzet.value = null }),
      yakinlar().then((v) => { yakinListe.value = v }).catch(() => { yakinListe.value = null }),
      yakinHastalarim().then(async (v) => {
        let liste = v?.hastalar ?? []
        if (!liste.length && kullanici.value?.rol === 'ADMIN') {
          liste = (await erisilenHastalar()).map((h) => ({
            hastaId: h.id, adSoyad: h.ad, taraf: h.iliski || 'ADMIN', iliski: h.iliski, bugun: { metin: 'Yakınlarını yönetmek için seç' },
          }))
        }
        yakinHastaListe.value = liste
      }).catch(() => { yakinHastaListe.value = [] }),
      hastaIlaclari().then((v) => { ilacListe.value = v }).catch(() => { ilacListe.value = null }),
    ]
    if (kullanici.value?.rol === 'DOKTOR') isler.push(doktorHastalari().then((v) => { doktor.value = v }).catch(() => { doktor.value = null }))
    const sonuclar = await Promise.allSettled(isler)
    const ilkHata = sonuclar.find((s) => s.status === 'rejected')
    if (ilkHata && !vital.value && !rapor.value && !kutu.value && !yakinHastaListe.value.length) {
      hata.value = ilkHata.reason?.mesaj || 'Takip verileri alınamadı. Hasta seçimini Profil’den kontrol et.'
    }
    if (rapor.value && raporluIlacAnalizi(rapor.value).raporHazir === false) {
      bildir('Rapor için yeterli kayıt yok. Raporlu ilaç geldikçe özet burada oluşur.', 'bilgi', { kisa: true })
    }
  } catch (e) {
    hata.value = e.mesaj || 'Takip verileri alınamadı.'
  } finally {
    yukleniyor.value = false
  }
}

onMounted(yukle)
watch(oturumKullanici, (k) => {
  sekme.value = ilkSekme(k?.rol)
  vital.value = null
  rapor.value = null
  kutu.value = null
  yukle()
})

async function okundu(id) {
  await bildirimOkundu(id)
  kutu.value = await bildirimler()
}

async function hepsiniOku() {
  await bildirimleriOkundu()
  kutu.value = await bildirimler()
}

async function olcumKaydet() {
  try {
    const c = await vitalKaydet({
      tur: form.value.tur,
      deger: Number(String(form.value.deger).replace(',', '.')),
      kaynak: form.value.kaynak,
      notlar: form.value.notlar || undefined,
    })
    bildir(c.mesaj || 'Ölçüm kaydedildi.')
    form.value.deger = ''
    form.value.notlar = ''
    vital.value = await vitaller(30)
  } catch (e) {
    bildir(e.mesaj || 'Ölçüm kaydedilemedi.', 'hata')
  }
}

async function dozIsaretle(d) {
  try {
    const c = await dozAlindi(d.dozId)
    bildir(c.mesaj || 'Doz işaretlendi.')
    yakinOzet.value = await yakinDurum(7)
  } catch (e) {
    bildir(e.mesaj || 'Doz işaretlenemedi.', 'hata')
  }
}

async function kontrolKaydet(receteId) {
  const tarih = kontrolTarih.value[receteId]
  if (!tarih) return
  try {
    await kontrolGuncelle(receteId, tarih)
    rapor.value = await raporluIlaclar()
    bildir('Kontrol tarihi güncellendi.')
  } catch (e) {
    bildir(e.mesaj || 'Kontrol tarihi güncellenemedi.', 'hata')
  }
}

async function hastaAc(h) {
  hastaSec(String(h.hastaId))
  seciliHasta.value = String(h.hastaId)
  sekme.value = 'rapor'
  await yukle()
}

async function yakinHastaAc(h) {
  hastaSec(String(h.hastaId))
  seciliHasta.value = String(h.hastaId)
  await yukle()
}

async function raporUzatKaydet(receteId) {
  const f = uzatForm.value[receteId] || {}
  if (!f.yeniBitis) return
  try {
    await raporUzat(receteId, f.yeniBitis, f.kontrolTarihi)
    rapor.value = await raporluIlaclar()
    if (kullanici.value?.rol === 'DOKTOR') doktor.value = await doktorHastalari()
    bildir('Rapor uzatıldı.')
  } catch (e) {
    bildir(e.mesaj || 'Rapor uzatılamadı.', 'hata')
  }
}

async function yakinEkleKaydet() {
  if (!seciliHasta.value) {
    bildir('Yakın eklemek için önce hastayı seç.', 'hata')
    return
  }
  try {
    await yakinEkle({
      eposta: yakinForm.value.eposta,
      iliski: yakinForm.value.iliski,
      onayYetkisi: yakinForm.value.onayYetkisi,
      ilacEklemeYetkisi: yakinForm.value.ilacEklemeYetkisi,
    })
    yakinForm.value.eposta = ''
    yakinListe.value = await yakinlar()
    bildir('Yakın eklendi.')
  } catch (e) {
    bildir(e.mesaj || 'Yakın eklenemedi.', 'hata')
  }
}

async function yakinCikar(kullaniciId) {
  try {
    await yakinKaldir(kullaniciId)
    yakinListe.value = await yakinlar()
    bildir('Yakın listeden çıkarıldı.')
  } catch (e) {
    bildir(e.mesaj || 'Yakın çıkarılamadı.', 'hata')
  }
}

async function yakinYetki(s, alan) {
  const yeni = alan === 'onayYetkisi' ? s.dozOnay !== 'EVET' : !s.ilacEkler
  try {
    await yakinGuncelle(s.kullaniciId, { [alan]: yeni })
    yakinListe.value = await yakinlar()
  } catch (e) {
    bildir(e.mesaj || 'Yetki güncellenemedi.', 'hata')
  }
}

async function onayModuDegistir(deger) {
  try {
    await onayModuKaydet(deger)
    yakinListe.value = await yakinlar()
    bildir('Onay modu güncellendi.')
  } catch (e) {
    bildir(e.mesaj || 'Onay modu güncellenemedi.', 'hata')
  }
}

const enFazlaOlcum = (tur) => Math.max(1, ...(tur.olcumler ?? []).map((o) => Number(o.deger) || 0))
const zamanKisa = (t) => {
  if (!t) return ''
  const d = new Date(t)
  return d.toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}
const olcumListesi = (tur) => [...(tur.olcumler ?? [])].reverse()
const olcumEnAz = (tur) => Math.min(...(tur.olcumler ?? []).map((o) => Number(o.deger) || 0), Number(tur.kritikAlt) || 0)
const olcumTavan = (tur) => Math.max(enFazlaOlcum(tur), Number(tur.kritikUst) || 0, 1)
const cubukYukseklik = (tur, deger) => {
  const tavan = olcumTavan(tur)
  const taban = Math.min(olcumEnAz(tur), tavan - 1)
  return Math.max(10, ((Number(deger) - taban) / (tavan - taban)) * 112)
}
const olcumYorum = computed(() => olcumAnalizi(vital.value))
const raporYorum = computed(() => raporluIlacAnalizi(rapor.value))

async function olcumPdf() {
  pdfYukleniyor.value = true
  try {
    const turler = vital.value?.turler ?? []
    await pdfKaydet({
      dosyaAdi: `e-ilac-olcum-${bugunDosya()}.pdf`,
      baslik: 'Ölçüm raporu',
      altBaslik: `Son ${vital.value?.gun ?? 30} gün · ${new Date().toLocaleString('tr-TR')}`,
      analiz: olcumYorum.value,
      bolumler: [
        {
          tur: 'gosterge',
          ogeler: turler.map((t) => ({ etiket: t.ad, deger: `${t.sonDeger} ${t.birim}` })),
        },
        ...turler.map((t) => ({
          tur: 'cubuk',
          baslik: `${t.ad} (${t.birim})`,
          ogeler: (t.olcumler ?? []).map((o) => ({
            etiket: `${tarihYaz(o.olcumZamani, true)} · ${o.deger}`,
            deger: Number(o.deger) || 0,
            renk: o.durum === 'NORMAL' ? '#2f6b4f' : '#9f1239',
          })),
        })),
        ...turler.map((t) => ({
          tur: 'tablo',
          baslik: `${t.ad} ölçüm listesi`,
          basliklar: ['Zaman', 'Değer', 'Durum'],
          satirlar: olcumListesi(t).map((o) => [tarihYaz(o.olcumZamani, true), `${o.deger} ${t.birim}`, o.durum]),
        })),
      ],
    })
  } finally {
    pdfYukleniyor.value = false
  }
}

async function raporPdf() {
  pdfYukleniyor.value = true
  try {
    const raporlar = rapor.value?.raporlar ?? []
    await pdfKaydet({
      dosyaAdi: `e-ilac-raporlu-ilac-${bugunDosya()}.pdf`,
      baslik: 'Raporlu ilaç özeti',
      altBaslik: new Date().toLocaleString('tr-TR'),
      analiz: raporYorum.value,
      bolumler: [
        {
          tur: 'gosterge',
          ogeler: [
            { etiket: 'Rapor', deger: rapor.value?.ozet?.raporSayisi ?? 0 },
            { etiket: 'Stok uyarısı', deger: rapor.value?.ozet?.stokUyarisi ?? 0 },
            { etiket: 'Yenileme gereken', deger: rapor.value?.ozet?.yenilemeGereken ?? 0 },
            { etiket: 'Kontrol uyarısı', deger: rapor.value?.ozet?.kontrolYaklasanVeyaGecen ?? 0 },
          ],
        },
        {
          tur: 'liste',
          baslik: 'Reçeteler',
          satirlar: raporlar.flatMap((r) => [
            `${r.receteNo || `Reçete ${r.receteId}`} · bitiş ${r.raporBitis} · ${r.raporDurumu}`,
            ...(r.ilaclar ?? []).map((i) => `${i.ilacAd}: kalan ${i.kalanAdet}, ${i.yeterlilikGun} gün`),
          ]),
        },
      ],
    })
  } finally {
    pdfYukleniyor.value = false
  }
}
</script>

<template>
  <div class="space-y-4">
  <KilitKatman v-if="!girisVar"
    baslik="Takip ekranı kilitli"
    mesaj="Ölçüm, rapor ve takip bilgilerini görüntülemek için giriş yap.">
    <SekmeGrubu model-value="vital" :sekmeler="sekmeler" />
    <div class="rounded-2xl bg-yuzey p-4 shadow-sm">
      <p class="text-sm font-semibold">Kısa analiz</p>
      <p class="mt-2 text-sm text-soluk">Ölçüm ve rapor özeti burada görünür.</p>
      <div class="mt-3 grid grid-cols-2 gap-2">
        <div class="h-14 rounded-xl bg-zemin" />
        <div class="h-14 rounded-xl bg-hata-acik" />
      </div>
    </div>
    <div class="rounded-2xl bg-yuzey p-4 shadow-sm">
      <p class="text-sm font-semibold">Nabız</p>
      <p class="mt-2 text-3xl font-semibold">78 <span class="text-base font-normal text-soluk">atım/dk</span></p>
      <div class="mt-4 flex h-24 items-end gap-1">
        <div class="h-16 flex-1 rounded-t bg-basari/70" />
        <div class="h-20 flex-1 rounded-t bg-basari/70" />
        <div class="h-14 flex-1 rounded-t bg-basari/70" />
        <div class="h-[4.5rem] flex-1 rounded-t bg-basari/70" />
        <div class="h-16 flex-1 rounded-t bg-hata/70" />
        <div class="h-[3.75rem] flex-1 rounded-t bg-basari/70" />
      </div>
    </div>
    <div class="rounded-2xl bg-yuzey p-4 shadow-sm">
      <p class="text-sm font-semibold">Raporlu ilaç</p>
      <div class="mt-3 h-10 rounded-xl bg-zemin" />
      <div class="mt-2 h-10 rounded-xl bg-hata-acik" />
    </div>
  </KilitKatman>
  <template v-else>
  <SekmeGrubu v-model="sekme" :sekmeler="sekmeler" />
  <p v-if="hata" class="text-sm text-hata">{{ hata }}</p>
  <p v-else-if="yukleniyor" class="text-center text-sm text-soluk">Yükleniyor…</p>

  <template v-else-if="sekme === 'doktor'">
    <Kart baslik="Doktor paneli" alt-baslik="Raporlu hastalar, öncelik sırasıyla">
      <ul v-if="doktor?.hastalar?.length" class="divide-y divide-cizgi">
        <li v-for="h in doktor.hastalar" :key="`${h.hastaId}-${h.receteId}`" class="py-3">
          <button type="button" class="flex w-full items-start justify-between gap-2 text-left" @click="hastaAc(h)">
            <div>
              <p class="font-medium">{{ h.hastaAdSoyad }}</p>
              <p class="text-sm text-soluk">Rapor {{ h.raporBitis }} · kontrol {{ h.kontrolTarihi || 'yok' }}</p>
              <p class="text-xs text-soluk">Uyum %{{ h.uyumYuzdesi30Gun ?? '–' }} · kritik stok {{ h.kritikStokIlacSayisi }}</p>
            </div>
            <Rozet :durum="h.oncelik" />
          </button>
          <form class="mt-2 flex flex-wrap gap-2" @submit.prevent="raporUzatKaydet(h.receteId)">
            <input v-model="(uzatForm[h.receteId] ||= {}).yeniBitis" type="date" class="flex-1 rounded-xl border border-cizgi px-3 py-2 text-sm" />
            <input v-model="(uzatForm[h.receteId] ||= {}).kontrolTarihi" type="date" class="flex-1 rounded-xl border border-cizgi px-3 py-2 text-sm" />
            <Buton type="submit" tur="ikincil">Raporu uzat</Buton>
          </form>
        </li>
      </ul>
      <BosDurum v-else mesaj="Raporlu hasta yok." />
    </Kart>
  </template>

  <Ilaclarim v-else-if="sekme === 'ilac'" :baslangic-hasta="seciliHasta" :form-acik="rota.query.ekle === '1'"
    @degisti="hastaIlaclari().then((v) => { ilacListe = v }).catch(() => {})" />

  <template v-else-if="sekme === 'vital'">
    <OlcumOzeti v-if="vital?.turler?.length" :turler="vital.turler" :gun="vital.gun ?? 30" />
    <AcilirKutu v-if="vital" ikon="grafik" baslik="Kısa analiz" alt-baslik="Yorumu gör, durum raporu oluştur">
      <AnalizKart :analiz="olcumYorum" :pdf-yukleniyor="pdfYukleniyor" @pdf="olcumPdf" />
    </AcilirKutu>
    <AcilirKutu v-if="vitalYazabilir()" ikon="arti" baslik="Ölçüm ekle" alt-baslik="Nabız, şeker, tansiyon ve diğerleri">
    <Kart baslik="Ölçüm gir" alt-baslik="Hasta, yakını veya yönetici kaydedebilir">
      <form class="space-y-3" @submit.prevent="olcumKaydet">
        <select v-model="form.tur" class="w-full rounded-xl border border-cizgi bg-yuzey px-3 py-2.5">
          <option v-for="t in TURLER" :key="t.kod" :value="t.kod">{{ t.ad }}</option>
        </select>
        <input v-model="form.deger" required inputmode="decimal" placeholder="Değer" class="w-full rounded-xl border border-cizgi px-3 py-2.5" />
        <select v-model="form.kaynak" class="w-full rounded-xl border border-cizgi bg-yuzey px-3 py-2.5">
          <option value="MANUEL">Manuel</option>
          <option value="CIHAZ">Cihaz</option>
        </select>
        <input v-model="form.notlar" maxlength="200" placeholder="Not (isteğe bağlı)" class="w-full rounded-xl border border-cizgi px-3 py-2.5" />
        <Buton type="submit" tam-genislik>Kaydet</Buton>
      </form>
    </Kart>
    </AcilirKutu>
    <Kart v-else baslik="Ölçümler" :alt-baslik="kullanici?.rol === 'DOKTOR' ? 'Doktor ölçümleri görür, kayıt giremez' : 'Bu rol ölçüm kaydı giremez'" />

    <Kart v-for="t in vital?.turler ?? []" :id="`olcum-${t.kod}`" :key="t.kod" class="scroll-mt-20" :baslik="t.ad" :alt-baslik="`${t.olcumSayisi} ölçüm · ortalama ${t.ortalama} ${t.birim}`">
      <div class="mb-3 flex items-end justify-between">
        <p class="text-3xl font-semibold">{{ t.sonDeger }} <span class="text-base font-normal text-soluk">{{ t.birim }}</span></p>
        <Rozet :durum="t.sonDurum" />
      </div>
      <p class="mb-3 text-xs text-soluk">Kritik aralık: {{ t.kritikAlt }}–{{ t.kritikUst }} {{ t.birim }} · son: {{ tarihYaz(t.sonOlcumZamani, true) }}</p>
      <div class="mb-3 grid grid-cols-3 gap-2 text-center">
        <div class="rounded-xl bg-zemin px-2 py-2"><p class="text-[11px] text-soluk">En düşük</p><p class="text-sm font-semibold">{{ t.enDusuk }}</p></div>
        <div class="rounded-xl bg-zemin px-2 py-2"><p class="text-[11px] text-soluk">Ortalama</p><p class="text-sm font-semibold">{{ t.ortalama }}</p></div>
        <div class="rounded-xl bg-zemin px-2 py-2"><p class="text-[11px] text-soluk">En yüksek</p><p class="text-sm font-semibold">{{ t.enYuksek }}</p></div>
      </div>
      <div class="flex gap-2">
        <div class="flex h-32 flex-col justify-between py-0.5 text-[11px] text-soluk">
          <span>{{ olcumTavan(t) }}</span>
          <span>{{ Math.round((olcumTavan(t) + Math.min(olcumEnAz(t), olcumTavan(t) - 1)) / 2) }}</span>
          <span>{{ Math.round(Math.min(olcumEnAz(t), olcumTavan(t) - 1)) }}</span>
        </div>
        <div class="relative min-w-0 flex-1">
          <div class="pointer-events-none absolute inset-x-0 top-0 h-32 border-l border-cizgi">
            <div class="absolute inset-x-0 top-0 border-t border-dashed border-cizgi" />
            <div class="absolute inset-x-0 top-1/2 border-t border-dashed border-cizgi" />
            <div class="absolute inset-x-0 bottom-0 border-t border-cizgi" />
          </div>
          <div class="flex h-32 items-end gap-1 pl-1" role="img" :aria-label="`${t.ad} ölçüm grafiği, eskiden yeniye`">
            <div v-for="o in t.olcumler" :key="o.olcumId" class="flex min-w-0 flex-1 flex-col items-center justify-end">
              <span v-if="(t.olcumler?.length ?? 0) <= 8" class="mb-0.5 text-[10px] font-medium">{{ o.deger }}</span>
              <div class="w-full rounded-t"
                :class="o.durum === 'NORMAL' ? 'bg-basari' : 'bg-hata'"
                :style="{ height: `${cubukYukseklik(t, o.deger)}px` }"
                :title="`${o.deger} ${t.birim} · ${o.olcumZamani}`" />
            </div>
          </div>
        </div>
      </div>
      <div v-if="t.olcumler?.length" class="mt-1 flex justify-between pl-8 text-[11px] text-soluk">
        <span>{{ zamanKisa(t.olcumler[0].olcumZamani) }}</span>
        <span v-if="t.olcumler.length > 2">{{ zamanKisa(t.olcumler[Math.floor((t.olcumler.length - 1) / 2)].olcumZamani) }}</span>
        <span>{{ zamanKisa(t.olcumler[t.olcumler.length - 1].olcumZamani) }}</span>
      </div>
      <p class="mt-1 text-xs text-soluk">Yeşil: normal aralık · kırmızı: kritik. Soldan sağa eskiden yeniye.</p>
      <div class="mt-3 overflow-x-auto">
        <table class="w-full text-left text-sm">
          <thead class="text-xs text-soluk">
            <tr><th class="py-2 font-medium">Zaman</th><th class="font-medium">Değer</th><th class="font-medium">Kaynak</th><th class="font-medium">Durum</th></tr>
          </thead>
          <tbody>
            <tr v-for="o in olcumListesi(t)" :key="`liste-${o.olcumId}`" class="border-t border-cizgi"
              :class="o.durum === 'NORMAL' ? '' : 'bg-hata-acik/70'">
              <td class="py-2">{{ tarihYaz(o.olcumZamani, true) }}</td>
              <td class="font-medium">{{ o.deger }} {{ t.birim }}</td>
              <td class="text-soluk">{{ o.kaynak === 'CIHAZ' ? 'Cihaz' : 'Manuel' }}</td>
              <td><Rozet :durum="o.durum" /></td>
            </tr>
          </tbody>
        </table>
      </div>
    </Kart>
    <BosDurum v-if="vital && !vital.turler?.length" mesaj="Son 30 günde ölçüm yok." />
  </template>

  <template v-else-if="sekme === 'rapor'">
    <AnalizKart v-if="rapor" :analiz="raporYorum" :pdf-yukleniyor="pdfYukleniyor" @pdf="raporPdf" />
    <div class="grid grid-cols-2 gap-3">
      <div class="derin-kutu p-4"><p class="text-xs text-white/80">Rapor</p><p class="text-2xl font-semibold">{{ rapor?.ozet?.raporSayisi ?? 0 }}</p></div>
      <div class="derin-kutu p-4">
        <p class="text-xs text-white/80">Stok uyarısı</p>
        <p class="text-2xl font-semibold">{{ rapor?.ozet?.stokUyarisi ?? 0 }}</p>
        <p v-if="rapor?.ozet?.stokUyarisi" class="text-xs font-medium">⚠ Stok uyarısı var</p>
      </div>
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
        <input v-model="kontrolTarih[r.receteId]" type="date" class="flex-1 rounded-xl border border-cizgi px-3 py-2 text-sm" />
        <Buton type="submit" tur="ikincil">Kontrol</Buton>
      </form>
      <form v-if="kullanici?.rol === 'DOKTOR'" class="mt-2 flex flex-wrap gap-2" @submit.prevent="raporUzatKaydet(r.receteId)">
        <input v-model="(uzatForm[r.receteId] ||= {}).yeniBitis" type="date" class="flex-1 rounded-xl border border-cizgi px-3 py-2 text-sm" />
        <Buton type="submit" tur="ikincil">Raporu uzat</Buton>
      </form>
    </Kart>
    <BosDurum v-if="rapor && !rapor.raporlar?.length" mesaj="Raporlu ilaç yok." />
  </template>

  <template v-else-if="sekme === 'bildirim'">
    <DerinKutu ikon="zil" baslik="Bildirim kutusu" :alt-baslik="`${kutu?.okunmamisSayisi ?? 0} okunmamış`">
      <Buton v-if="kutu?.okunmamisSayisi" tur="beyaz" class="mb-3" @click="hepsiniOku">Tümünü okundu yap</Buton>
      <ul v-if="kutu?.bildirimler?.length" class="space-y-2">
        <li v-for="b in kutu.bildirimler" :key="b.bildirimId" class="derin-ic px-3 py-3">
          <div class="flex items-start justify-between gap-2">
            <div>
              <p class="text-xs text-white/80">{{ b.tur }} · {{ tarihYaz(b.olusturmaZamani, true) }}</p>
              <p :class="b.okunduMu ? 'text-white/80' : 'font-medium'">{{ b.mesaj }}</p>
            </div>
            <button v-if="!b.okunduMu" type="button" class="text-xs font-medium" @click="okundu(b.bildirimId)">Okundu</button>
          </div>
        </li>
      </ul>
      <p v-else class="text-sm">Bildirim yok.</p>
    </DerinKutu>
  </template>

  <template v-else>
    <Kart v-if="kullanici?.rol === 'YAKIN' || kullanici?.rol === 'ADMIN' || yakinHastaListe.length" baslik="Takip edilen hastalar" alt-baslik="Seçince ölçüm, rapor ve yakın listesi bu hastaya göre gelir">
      <ul v-if="yakinHastaListe.length" class="divide-y divide-cizgi">
        <li v-for="h in yakinHastaListe" :key="h.hastaId" class="flex items-center justify-between gap-3 py-3">
          <div class="min-w-0">
            <p class="font-medium">{{ h.adSoyad }}</p>
            <p class="text-sm text-soluk">{{ h.iliski || h.taraf }} · {{ h.bugun?.metin || 'Bugünkü özet yok' }}</p>
          </div>
          <Buton
            :tur="String(h.hastaId) === String(seciliHasta) ? 'ana' : 'ikincil'"
            class="!px-3 !py-1.5 text-xs shrink-0"
            :disabled="String(h.hastaId) === String(seciliHasta)"
            @click="yakinHastaAc(h)"
          >
            {{ String(h.hastaId) === String(seciliHasta) ? 'Seçili' : 'Seç' }}
          </Buton>
        </li>
      </ul>
      <BosDurum v-else mesaj="Takip edilen hasta yok." />
    </Kart>
    <DerinKutu v-if="yakinOzet" ikon="hap" baslik="İlacını içti mi?" :alt-baslik="yakinOzet.hasta?.adSoyad">
      <p class="text-sm">{{ yakinOzet.ozet?.metin }}</p>
      <p class="mt-1 text-xs text-white/85">30 günlük uyum: %{{ yakinOzet.uyumYuzdesi30Gun ?? '–' }}</p>
      <ul class="mt-3 space-y-2">
        <li v-for="d in yakinOzet.dozlar" :key="d.dozId" class="derin-ic flex items-center justify-between gap-2 px-3 py-2">
          <div>
            <p class="text-sm font-medium">{{ d.ilacAd }}</p>
            <p class="text-xs text-white/85">{{ d.etiket?.metin }} <span v-if="d.isaretleyen">· {{ d.isaretleyen.adSoyad }}</span></p>
          </div>
          <Buton v-if="d.onaylayabilirMi && d.durum === 'BEKLIYOR'" tur="beyaz" class="!px-3 !py-1 text-xs" @click="dozIsaretle(d)">İçti</Buton>
        </li>
      </ul>
    </DerinKutu>
    <Kart v-if="yakinListe" baslik="Yakınlar" :alt-baslik="yakinListe.onayModuAciklama">
      <label class="mb-3 block text-sm">Onay modu
        <select :value="yakinListe.onayModu" class="mt-1 w-full rounded-xl border border-cizgi bg-yuzey px-3 py-2" @change="onayModuDegistir($event.target.value)">
          <option v-for="m in ONAY_MODLARI" :key="m" :value="m">{{ m }}</option>
        </select>
      </label>
      <ul class="divide-y divide-cizgi">
        <li v-for="s in yakinListe.matris" :key="`${s.taraf}-${s.kullaniciId}`" class="py-2 text-sm">
          <p class="font-medium">{{ s.adSoyad }} <span class="text-soluk">· {{ s.iliski || s.taraf }}</span></p>
          <p class="text-xs text-soluk">Onay: {{ s.dozOnay }} · ilaç ekler: {{ s.ilacEkler ? 'evet' : 'hayır' }}</p>
          <div v-if="s.taraf === 'YAKIN'" class="mt-2 flex flex-wrap gap-2">
            <button type="button" class="text-xs text-ana" @click="yakinYetki(s, 'onayYetkisi')">Onay yetkisi</button>
            <button type="button" class="text-xs text-ana" @click="yakinYetki(s, 'ilacEklemeYetkisi')">İlaç ekleme</button>
            <button type="button" class="text-xs text-hata" @click="yakinCikar(s.kullaniciId)">Çıkar</button>
          </div>
        </li>
      </ul>
      <form class="mt-3 space-y-2" @submit.prevent="yakinEkleKaydet">
        <input v-model="yakinForm.eposta" type="email" required placeholder="Yakının e-postası" class="w-full rounded-xl border border-cizgi px-3 py-2 text-sm" />
        <select v-model="yakinForm.iliski" class="w-full rounded-xl border border-cizgi bg-yuzey px-3 py-2 text-sm">
          <option v-for="i in ILISKILER" :key="i" :value="i">{{ i }}</option>
        </select>
        <label class="flex items-center gap-2 text-sm"><input v-model="yakinForm.onayYetkisi" type="checkbox" /> Onay yetkisi</label>
        <label class="flex items-center gap-2 text-sm"><input v-model="yakinForm.ilacEklemeYetkisi" type="checkbox" /> İlaç ekleme</label>
        <Buton type="submit" tam-genislik>Yakın ekle</Buton>
      </form>
    </Kart>
    <Kart v-if="ilacListe" baslik="Etkin ilaçlar">
      <ul class="divide-y divide-cizgi text-sm">
        <li v-for="i in ilacListe.ilaclar ?? []" :key="i.receteKalemId" class="py-2">
          <p class="font-medium">{{ i.ilacAd || i.ad }}</p>
          <p class="text-xs text-soluk">{{ i.ekleyen?.kaynak || i.kaynak }}</p>
        </li>
      </ul>
      <Buton class="mt-3" tur="ikincil" tam-genislik @click="sekme = 'ilac'">İlaç ekle</Buton>
    </Kart>
    <BosDurum v-if="!yakinOzet && !yakinListe && !yakinHastaListe.length" mesaj="Yakın bilgisi alınamadı." />
  </template>
  </template>
  </div>
</template>
