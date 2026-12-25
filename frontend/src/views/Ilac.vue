<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import Kart from '../components/Kart.vue'
import Buton from '../components/Buton.vue'
import BosDurum from '../components/BosDurum.vue'
import Rozet from '../components/Rozet.vue'
import SekmeGrubu from '../components/SekmeGrubu.vue'
import EczaneHaritasi from '../components/EczaneHaritasi.vue'
import TalepHaritasi from '../components/TalepHaritasi.vue'
import KameraTarayici from '../components/KameraTarayici.vue'
import KilitKatman from '../components/KilitKatman.vue'
import { oturumKullanici, oturumVar } from '../api/istemci'
import { barkodOku, ilacAra, ilacOzeti } from '../api/tanima'
import { hastaIlaclari } from '../api/yakin'
import { prospektusSohbet } from '../api/prospektus'
import {
  ayirtmaIptal, eczaneAyirtmalari, eczaneStokGuncelle, eczaneStokOku, ayirtmaOnayla, ayirtmaReddet, ayirtmaTeslim,
  haberVerIptal, haberVerKaydet, haberVerListe, hastaAyirtmalari, ilacAyirt, muadilOner, stokSorgula, talepHaritasi,
} from '../api/radar'

const barkod = ref('8699514010103')
const ad = ref('')
const il = ref('Manisa')
const ilce = ref('')
const hata = ref('')
const sonuc = ref(null)
const ozet = ref(null)
const ozetHata = ref('')
const arama = ref([])
const stok = ref(null)
const muadil = ref(null)
const not = ref('')
const konum = ref(null)
const ayirtmalar = ref([])
const eczaneKuyruk = ref([])
const eczaneStok = ref(null)
const eczaneStokAdet = ref('')
const harita = ref(null)
const haberler = ref([])
const kameraAcik = ref(false)
const sesDurumu = ref('') // '' | 'okuyor' | 'duraklatildi'
const sohbetSoru = ref('')
const sohbetCevap = ref('')
const sohbetHata = ref('')
const sohbetYukleniyor = ref(false)
const receteKalemleri = ref([])
const secilenKalem = ref({})
const gorunum = ref('liste') // liste | harita
const iptalOnay = ref('')
const simdi = ref(Date.now())
let sesNesil = 0
let saat = null
const AKTIF_AYIRTMA = ['BEKLIYOR', 'ONAYLANDI']

const AC_TOK = { AC: 'Aç karnına', TOK: 'Tok karnına', FARKETMEZ: 'Aç veya tok fark etmez' }

const girisVar = computed(() => !!oturumKullanici.value || oturumVar())
const eczaci = computed(() => oturumKullanici.value?.rol === 'ECZACI')
const gosterilenAyirtmalar = computed(() => ayirtmalar.value.slice(0, 15))

function radarHata(e, yedek) {
  if (e.durum === 401) return 'Oturum bulunamadı, tekrar giriş yap.'
  if (e.durum === 403) {
    return eczaci.value
      ? 'Bu işlem için yetkin yok: ayırtma, çalıştığın eczaneye ait değil veya hesabın eczacı olarak bu eczaneye bağlı değil.'
      : 'Bu işlem için yetkin yok.'
  }
  if (e.durum === 404) return 'Ayırtma bulunamadı.'
  if (e.durum === 409) return 'Ayırtmanın durumu bu işleme uygun değil (süresi dolmuş veya başka bir işlem yapılmış olabilir).'
  if (e.durum === 503) return 'Servise şu an ulaşılamıyor, biraz sonra tekrar dene.'
  return e.mesaj || yedek
}

function kalanDk(a) {
  if (!AKTIF_AYIRTMA.includes(a.durum)) return 0
  const bitis = Date.parse(a.bitisZamani)
  return Number.isNaN(bitis) ? a.kalanDakika : Math.max(0, Math.ceil((bitis - simdi.value) / 60000))
}

function konumAl() {
  if (!navigator.geolocation) return
  navigator.geolocation.getCurrentPosition(
    (p) => { konum.value = { enlem: p.coords.latitude, boylam: p.coords.longitude } },
    () => { konum.value = null },
    { enableHighAccuracy: false, timeout: 8000 },
  )
}

function sohbetSifirla() {
  sohbetSoru.value = ''
  sohbetCevap.value = ''
  sohbetHata.value = ''
}

async function ozetYukle(ilacId) {
  ozet.value = null
  ozetHata.value = ''
  sohbetSifirla()
  try {
    ozet.value = await ilacOzeti(ilacId)
  } catch (e) {
    ozetHata.value = e.kod === 'PROSPEKTUS_YOK' ? 'Bu ilaç için prospektüs özeti yok.' : (e.mesaj || 'Özet alınamadı.')
  }
}

async function sohbetSor() {
  const soru = sohbetSoru.value.trim()
  if (!soru) return
  sohbetHata.value = ''
  sohbetCevap.value = ''
  sohbetYukleniyor.value = true
  try {
    const c = await prospektusSohbet({
      ilacId: sonuc.value?.ilac?.ilacId,
      barkod: barkod.value.trim(),
      soru,
    })
    sohbetCevap.value = c.cevap || ''
  } catch (e) {
    sohbetHata.value = e.mesaj || 'Soru yanıtlanamadı.'
  } finally {
    sohbetYukleniyor.value = false
  }
}

async function tani() {
  hata.value = ''
  ozet.value = null
  ozetHata.value = ''
  stok.value = null
  muadil.value = null
  if (!girisVar.value) { hata.value = 'Giriş yapman gerekiyor.'; return }
  try {
    sonuc.value = await barkodOku(barkod.value.trim())
    if (sonuc.value.ilac?.ilacId) await ozetYukle(sonuc.value.ilac.ilacId)
  } catch (e) {
    sonuc.value = null
    hata.value = e.durum === 401 ? 'Giriş yapman gerekiyor.' : (e.mesaj || 'İlaç bulunamadı.')
  }
}

async function kameraSonuc(r) {
  kameraAcik.value = false
  if (r.ilac?.barkod) {
    barkod.value = r.ilac.barkod
    sonuc.value = r
    if (r.ilac.ilacId) await ozetYukle(r.ilac.ilacId)
    return
  }
  if (r.adaylar?.length) {
    arama.value = r.adaylar
    not.value = r.mesaj || 'Aday ilaçlar bulundu.'
    return
  }
  hata.value = r.mesaj || 'İlaç bulunamadı.'
}

async function ara() {
  hata.value = ''
  if (!girisVar.value) { hata.value = 'Giriş yapman gerekiyor.'; return }
  try {
    const y = await ilacAra(ad.value.trim())
    arama.value = y.ilaclar ?? y.sonuclar ?? (Array.isArray(y) ? y : [])
  } catch (e) {
    hata.value = e.mesaj || 'Arama yapılamadı.'
  }
}

function kalemlerIcin(hedefBarkod) {
  return receteKalemleri.value.filter((k) => k.barkod === hedefBarkod)
}

function kalemIdIcin(hedefBarkod) {
  const liste = kalemlerIcin(hedefBarkod)
  if (liste.length === 1) return liste[0].receteKalemId
  if (liste.length > 1) return Number(secilenKalem.value[hedefBarkod] || liste[0].receteKalemId)
  return undefined
}

async function kalemleriYukle() {
  if (!girisVar.value || eczaci.value) {
    receteKalemleri.value = []
    return
  }
  try {
    const y = await hastaIlaclari()
    receteKalemleri.value = y.ilaclar ?? []
  } catch {
    receteKalemleri.value = []
  }
}

async function stokBak(hedefBarkod = barkod.value) {
  hata.value = ''
  try {
    stok.value = await stokSorgula(hedefBarkod.trim(), il.value.trim(), ilce.value.trim(), konum.value)
    barkod.value = hedefBarkod.trim()
    await kalemleriYukle()
  } catch (e) {
    stok.value = null
    hata.value = e.mesaj || 'Stok sorgulanamadı.'
  }
}

async function muadilBak() {
  try {
    muadil.value = await muadilOner(barkod.value.trim(), il.value.trim(), konum.value)
    await kalemleriYukle()
  } catch (e) {
    hata.value = e.mesaj || 'Muadil alınamadı.'
  }
}

async function ayirt(eczaneKodu, hedefBarkod = barkod.value) {
  try {
    const kod = hedefBarkod.trim()
    const c = await ilacAyirt(kod, eczaneKodu, kalemIdIcin(kod))
    not.value = `Ayırtma alındı: ${c.ayirtmaKodu} · ${c.sureDakika ?? 60} dk`
    await ayirtlariYukle()
  } catch (e) {
    not.value = e.mesaj || 'Ayırtma yapılamadı.'
  }
}

async function ayirtlariYukle() {
  if (!girisVar.value || eczaci.value) return
  try {
    const y = await hastaAyirtmalari()
    ayirtmalar.value = y.ayirtmalar ?? []
  } catch {
    ayirtmalar.value = []
  }
}

async function iptal(kod) {
  try {
    await ayirtmaIptal(kod)
    not.value = 'Ayırtma iptal edildi.'
    await ayirtlariYukle()
  } catch (e) {
    not.value = radarHata(e, 'İptal edilemedi.')
  } finally {
    iptalOnay.value = ''
  }
}

async function kuyrukYukle() {
  if (!eczaci.value) return
  try {
    const y = await eczaneAyirtmalari()
    eczaneKuyruk.value = y.ayirtmalar ?? []
  } catch (e) {
    hata.value = e.mesaj || 'Kuyruk alınamadı.'
  }
}

async function eczaciIslem(kod, islem) {
  try {
    const fn = { onayla: ayirtmaOnayla, reddet: ayirtmaReddet, teslim: ayirtmaTeslim }[islem]
    const c = await fn(kod)
    not.value = `${kod}: ${c.durum}`
    await kuyrukYukle()
  } catch (e) {
    not.value = radarHata(e, 'İşlem yapılamadı.')
    await kuyrukYukle()
  }
}

async function eczaneStokBak() {
  if (!eczaci.value) return
  hata.value = ''
  try {
    eczaneStok.value = await eczaneStokOku(barkod.value.trim())
    eczaneStokAdet.value = String(eczaneStok.value.adet ?? 0)
  } catch (e) {
    eczaneStok.value = null
    hata.value = e.mesaj || 'Eczane stoğu alınamadı.'
  }
}

async function eczaneStokYaz() {
  if (!eczaci.value) return
  try {
    const c = await eczaneStokGuncelle(barkod.value.trim(), Number(eczaneStokAdet.value))
    not.value = `${c.eczaneKodu} stoğu ${c.adet} adet olarak yazıldı.`
    await eczaneStokBak()
    if (il.value.trim()) await stokBak()
  } catch (e) {
    not.value = e.mesaj || 'Stok güncellenemedi.'
  }
}

async function haritaYukle() {
  try {
    harita.value = await talepHaritasi(il.value.trim(), ilce.value.trim())
  } catch (e) {
    hata.value = e.mesaj || 'Talep haritası alınamadı.'
  }
}

async function haberleriYukle() {
  if (!girisVar.value) return
  try {
    const y = await haberVerListe()
    haberler.value = y.kayitlar ?? []
  } catch {
    haberler.value = []
  }
}

async function haberVer() {
  try {
    await haberVerKaydet({ barkod: barkod.value.trim(), il: il.value.trim(), ...(ilce.value.trim() ? { ilce: ilce.value.trim() } : {}) })
    not.value = 'Stok gelince haber verilecek.'
    await haberleriYukle()
  } catch (e) {
    not.value = e.mesaj || 'Kayıt açılamadı.'
  }
}

async function haberIptal(id) {
  try {
    await haberVerIptal(id)
    await haberleriYukle()
  } catch (e) {
    not.value = e.mesaj || 'İptal edilemedi.'
  }
}

function turkceSes() {
  return window.speechSynthesis?.getVoices().find((v) => v.lang?.toLowerCase().startsWith('tr'))
}

function sesKes() {
  sesNesil += 1
  window.speechSynthesis?.cancel()
  sesDurumu.value = ''
}

function sesliOku() {
  const metin = ozet.value?.sesliMetin
  if (!metin || !window.speechSynthesis) return
  if (sesDurumu.value === 'duraklatildi') {
    sesDevam()
    return
  }
  sesKes()
  const n = sesNesil
  const u = new SpeechSynthesisUtterance(metin)
  u.lang = 'tr-TR'
  u.rate = 0.9
  const ses = turkceSes()
  if (ses) u.voice = ses
  u.onstart = () => { if (n === sesNesil) sesDurumu.value = 'okuyor' }
  u.onend = () => { if (n === sesNesil && sesDurumu.value === 'okuyor') sesDurumu.value = '' }
  u.onerror = () => { if (n === sesNesil) sesDurumu.value = '' }
  sesDurumu.value = 'okuyor'
  window.speechSynthesis.speak(u)
}

function sesDuraklat() {
  if (sesDurumu.value !== 'okuyor' || !window.speechSynthesis) return
  window.speechSynthesis.pause()
  sesDurumu.value = 'duraklatildi'
}

function sesDevam() {
  if (sesDurumu.value !== 'duraklatildi' || !window.speechSynthesis) return
  window.speechSynthesis.resume()
  sesDurumu.value = 'okuyor'
}

async function adaySec(ilac) {
  barkod.value = ilac.barkod
  await tani()
}

watch(ozet, () => sesKes())

function ilacYukle() {
  if (!girisVar.value) return
  konumAl()
  ayirtlariYukle()
  kuyrukYukle()
  haberleriYukle()
  kalemleriYukle()
}

onMounted(() => {
  ilacYukle()
  saat = setInterval(() => { simdi.value = Date.now() }, 1000)
})
watch(oturumKullanici, ilacYukle)

onUnmounted(() => {
  sesKes()
  clearInterval(saat)
})
</script>

<template>
  <KilitKatman v-if="!girisVar"
    baslik="İlaç ekranı kilitli"
    mesaj="İlaç tanıma, prospektüs ve stok bilgilerini görüntülemek için giriş yap.">
    <div class="rounded-2xl bg-yuzey p-4 shadow-sm">
      <div class="h-4 w-32 rounded bg-zemin" />
      <div class="mt-3 h-11 rounded-xl bg-zemin" />
      <div class="mt-2 h-11 rounded-xl bg-ana-acik" />
    </div>
    <div class="rounded-2xl bg-yuzey p-4 shadow-sm">
      <div class="h-4 w-40 rounded bg-zemin" />
      <div class="mt-3 h-16 rounded-xl bg-zemin" />
    </div>
  </KilitKatman>
  <template v-else>
  <Kart v-if="eczaci" baslik="Eczane kuyruğu" alt-baslik="Bekleyen ve onaylı ayırtmalar">
    <ul v-if="eczaneKuyruk.length" class="divide-y divide-cizgi">
      <li v-for="a in eczaneKuyruk" :key="a.ayirtmaKodu" class="py-3 text-sm">
        <p class="font-medium">{{ a.ilacAd }} · {{ a.adet }} adet</p>
        <p class="text-xs text-soluk">{{ a.ayirtmaKodu }} · {{ a.durum }} · {{ a.kalanDakika }} dk · {{ a.hastaAdSoyad || `hasta ${a.hastaId}` }}</p>
        <div class="mt-2 flex flex-wrap gap-2">
          <Buton v-if="a.durum === 'BEKLIYOR'" tur="ikincil" class="!px-3 !py-1 text-xs" @click="eczaciIslem(a.ayirtmaKodu, 'onayla')">Onayla</Buton>
          <Buton v-if="a.durum === 'ONAYLANDI'" tur="ikincil" class="!px-3 !py-1 text-xs" @click="eczaciIslem(a.ayirtmaKodu, 'teslim')">Teslim</Buton>
          <Buton tur="ikincil" class="!px-3 !py-1 text-xs" @click="eczaciIslem(a.ayirtmaKodu, 'reddet')">Reddet</Buton>
        </div>
      </li>
    </ul>
    <BosDurum v-else mesaj="Açık ayırtma yok." />
  </Kart>

  <Kart v-if="eczaci" baslik="Eczane stoğu" alt-baslik="Stok eczanenin malıdır; adedi siz yazarsınız">
    <form class="space-y-3" @submit.prevent="eczaneStokBak">
      <input v-model="barkod" inputmode="numeric" placeholder="Barkod" class="w-full rounded-xl border border-cizgi px-3 py-2.5" />
      <Buton type="submit" tur="ikincil" tam-genislik>Stoğu getir</Buton>
    </form>
    <div v-if="eczaneStok" class="mt-3 space-y-2">
      <p class="text-sm">{{ eczaneStok.ilacAd }} · {{ eczaneStok.eczaneAd }} ({{ eczaneStok.eczaneKodu }})</p>
      <p class="text-xs text-soluk">Kayıtlı fiziksel stok: {{ eczaneStok.adet }} adet</p>
      <div class="flex gap-2">
        <input v-model="eczaneStokAdet" inputmode="numeric" placeholder="Yeni adet" class="flex-1 rounded-xl border border-cizgi px-3 py-2.5" />
        <Buton tur="ikincil" @click="eczaneStokYaz">Güncelle</Buton>
      </div>
    </div>
  </Kart>

  <Kart baslik="İlaç tanıma" alt-baslik="Barkod, kamera veya ad">
    <form class="space-y-3" @submit.prevent="tani">
      <input v-model="barkod" inputmode="numeric" placeholder="Barkod" class="w-full rounded-xl border border-cizgi px-3 py-2.5" />
      <Buton type="submit" tam-genislik>Barkodu tanı</Buton>
    </form>
    <form class="mt-3 flex gap-2" @submit.prevent="ara">
      <input v-model="ad" placeholder="İlaç adı" class="flex-1 rounded-xl border border-cizgi px-3 py-2.5" />
      <Buton type="submit" tur="ikincil">Ara</Buton>
    </form>
    <div class="mt-3">
      <Buton tur="ikincil" tam-genislik @click="kameraAcik = !kameraAcik">{{ kameraAcik ? 'Kamerayı gizle' : 'Kamera ile tara' }}</Buton>
      <KameraTarayici v-if="kameraAcik" class="mt-3" @sonuc="kameraSonuc" @hata="(m) => hata = m" />
    </div>
    <p v-if="hata" class="mt-2 text-sm text-hata">{{ hata }}</p>
    <p v-if="not" class="mt-2 text-sm text-ana-koyu">{{ not }}</p>
  </Kart>

  <Kart v-if="arama.length" baslik="Arama sonuçları">
    <ul class="divide-y divide-cizgi">
      <li v-for="i in arama" :key="i.ilacId || i.barkod">
        <button type="button" class="w-full py-2 text-left text-sm" @click="adaySec(i)">{{ i.ad }} · {{ i.barkod }}</button>
      </li>
    </ul>
  </Kart>

  <Kart v-if="sonuc?.ilac" :baslik="sonuc.ilac.ad" :alt-baslik="sonuc.ilac.etkenMadde">
    <p class="text-sm text-soluk">{{ sonuc.ilac.form }} {{ sonuc.ilac.doz }} · {{ sonuc.ilac.uretici }}</p>
    <ul v-if="sonuc.uyarilar?.length" class="mt-2 text-sm text-uyari">
      <li v-for="u in sonuc.uyarilar" :key="u.kod">{{ u.mesaj }}</li>
    </ul>
    <div class="mt-3 grid grid-cols-2 gap-2">
      <Buton tur="ikincil" @click="stokBak()">Stok sor</Buton>
      <Buton tur="ikincil" @click="muadilBak">Muadil</Buton>
    </div>
    <div class="mt-3 grid grid-cols-2 gap-2">
      <input v-model="il" placeholder="İl" class="rounded-xl border border-cizgi px-3 py-2 text-sm" />
      <input v-model="ilce" placeholder="İlçe" class="rounded-xl border border-cizgi px-3 py-2 text-sm" />
    </div>
    <Buton v-if="!eczaci" class="mt-2" tur="ikincil" tam-genislik @click="haberVer">Gelince haber ver</Buton>
    <p v-if="konum" class="mt-2 text-xs text-soluk">Konum alındı; mesafe sıralaması kullanılacak.</p>
  </Kart>

  <Kart v-if="ozet" baslik="Prospektüs özeti" :alt-baslik="ozet.kaynak?.aciklama">
    <p class="text-sm">{{ ozet.ozet?.neIcinKullanilir }}</p>
    <p class="mt-2 text-sm text-soluk">{{ ozet.ozet?.nasilKullanilir }}</p>
    <p v-if="ozet.ozet?.acTok" class="mt-2 text-sm">{{ AC_TOK[ozet.ozet.acTok] || ozet.ozet.acTok }}</p>
    <ul v-if="ozet.ozet?.onemliUyarilar?.length" class="mt-2 list-disc pl-5 text-sm">
      <li v-for="u in ozet.ozet.onemliUyarilar" :key="u">{{ u }}</li>
    </ul>
    <p v-if="ozet.ozet?.sikYanEtkiler?.length" class="mt-2 text-sm text-soluk">Yan etki: {{ ozet.ozet.sikYanEtkiler.join(', ') }}</p>
    <p v-if="ozet.ozet?.kimlerKullanmamali?.length" class="mt-1 text-sm text-soluk">Kullanmamalı: {{ ozet.ozet.kimlerKullanmamali.join(', ') }}</p>
    <p v-if="ozet.ozet?.hemenDoktoraBasvurun?.length" class="mt-1 text-sm text-hata">Doktora başvur: {{ ozet.ozet.hemenDoktoraBasvurun.join(', ') }}</p>
    <p v-if="ozet.ozet?.etkilesimler?.length" class="mt-1 text-sm text-soluk">Etkileşim: {{ ozet.ozet.etkilesimler.join(', ') }}</p>
    <p v-if="ozet.ozet?.saklama" class="mt-1 text-sm text-soluk">Saklama: {{ ozet.ozet.saklama }}</p>
    <p v-if="ozet.uyari" class="mt-2 text-xs text-soluk">{{ ozet.uyari }}</p>
    <div class="mt-3 flex flex-wrap gap-2">
      <Buton tur="ikincil" @click="sesliOku">{{ sesDurumu === 'okuyor' ? 'Baştan oku' : sesDurumu === 'duraklatildi' ? 'Devam' : 'Sesli oku' }}</Buton>
      <Buton v-if="sesDurumu === 'okuyor'" tur="ikincil" @click="sesDuraklat">Duraklat</Buton>
      <Buton v-if="sesDurumu" tur="ikincil" @click="sesKes">Durdur</Buton>
    </div>
    <p v-if="sesDurumu" class="mt-2 text-xs text-soluk">{{ sesDurumu === 'okuyor' ? 'Okunuyor…' : 'Duraklatıldı' }}</p>
    <form class="mt-4 space-y-2" @submit.prevent="sohbetSor">
      <p class="text-sm font-medium">Prospektüse sor</p>
      <input v-model="sohbetSoru" maxlength="1000" placeholder="Örn. Bu ilaç ne için kullanılır?" class="w-full rounded-xl border border-cizgi px-3 py-2 text-sm" />
      <Buton type="submit" tur="ikincil" tam-genislik :disabled="sohbetYukleniyor || !sohbetSoru.trim()">{{ sohbetYukleniyor ? 'Yanıtlanıyor…' : 'Sor' }}</Buton>
    </form>
    <p v-if="sohbetHata" class="mt-2 text-sm text-hata">{{ sohbetHata }}</p>
    <p v-if="sohbetCevap" class="mt-3 whitespace-pre-wrap text-sm">{{ sohbetCevap }}</p>
  </Kart>
  <p v-else-if="ozetHata" class="text-sm text-uyari">{{ ozetHata }}</p>

  <Kart v-if="stok" baslik="Eczane stoğu" :alt-baslik="stok.ilac?.ad">
    <div v-if="kalemlerIcin(barkod).length > 1" class="mb-3">
      <label class="mb-1 block text-xs text-soluk">Bu ilaç için birden fazla reçete kalemi var</label>
      <select v-model="secilenKalem[barkod]" class="w-full rounded-xl border border-cizgi px-3 py-2 text-sm">
        <option v-for="k in kalemlerIcin(barkod)" :key="k.receteKalemId" :value="k.receteKalemId">
          {{ k.ilacAd }} · kalan {{ k.kalanAdet }} · {{ k.bitisTarihi }}
        </option>
      </select>
    </div>
    <p v-else-if="kalemlerIcin(barkod).length === 1" class="mb-3 text-xs text-soluk">
      Ayırtma reçete kalemine bağlanacak; teslimde hasta stoğu artar.
    </p>
    <template v-if="stok.eczaneler?.length">
      <SekmeGrubu v-model="gorunum" class="mb-3" :sekmeler="[{ deger: 'liste', etiket: 'Liste' }, { deger: 'harita', etiket: 'Harita' }]" />
      <ul v-if="gorunum === 'liste'" class="divide-y divide-cizgi">
        <li v-for="e in stok.eczaneler" :key="e.eczaneKodu" class="flex items-center justify-between gap-2 py-2 text-sm">
          <div>
            <p class="font-medium">
              {{ e.ad }}
              <span v-if="e.onerilenMi" class="ml-1 rounded-full bg-bilgi-acik px-2 py-0.5 text-xs font-medium text-bilgi">Önerilen</span>
            </p>
            <p class="text-xs text-soluk">
              {{ e.ilce }} · {{ e.adet }} adet
              <span v-if="e.nobetciMi"> · nöbetçi</span>
              <span v-if="e.mesafeKm != null"> · {{ e.mesafeKm }} km</span>
              <span v-if="e.guvenSkoru != null"> · güven {{ e.guvenSkoru }}</span>
            </p>
          </div>
          <Buton v-if="e.adet > 0 && !eczaci" tur="ikincil" class="!px-3 !py-1 text-xs" @click="ayirt(e.eczaneKodu)">Ayırt</Buton>
        </li>
      </ul>
      <EczaneHaritasi v-else :eczaneler="stok.eczaneler" :ayirt-acik="!eczaci" @ayirt="ayirt" />
    </template>
    <BosDurum v-else mesaj="Bu ilde stok yok." />
  </Kart>

  <Kart v-if="muadil?.muadiller?.length" baslik="Muadiller">
    <ul class="space-y-3 text-sm">
      <li v-for="m in muadil.muadiller" :key="m.barkod" class="rounded-xl bg-zemin px-3 py-2">
        <p class="font-medium">{{ m.ad }}</p>
        <p class="text-xs text-soluk">{{ m.eczaneler?.length || 0 }} eczane</p>
        <div class="mt-2 flex gap-2">
          <Buton tur="ikincil" class="!px-3 !py-1 text-xs" @click="stokBak(m.barkod)">Stok</Buton>
        </div>
        <div v-if="kalemlerIcin(m.barkod).length > 1" class="mt-2">
          <select v-model="secilenKalem[m.barkod]" class="w-full rounded-xl border border-cizgi px-3 py-2 text-sm">
            <option v-for="k in kalemlerIcin(m.barkod)" :key="k.receteKalemId" :value="k.receteKalemId">
              {{ k.ilacAd }} · kalan {{ k.kalanAdet }}
            </option>
          </select>
        </div>
        <ul v-if="m.eczaneler?.length" class="mt-2 divide-y divide-cizgi">
          <li v-for="e in m.eczaneler" :key="e.eczaneKodu" class="flex items-center justify-between py-1">
            <span>
              {{ e.ad }} · {{ e.adet }}
              <span v-if="e.onerilenMi" class="ml-1 text-xs text-bilgi">Önerilen</span>
            </span>
            <Buton v-if="e.adet > 0 && !eczaci" tur="ikincil" class="!px-3 !py-1 text-xs" @click="ayirt(e.eczaneKodu, m.barkod)">Ayırt</Buton>
          </li>
        </ul>
      </li>
    </ul>
  </Kart>

  <Kart v-if="!eczaci && ayirtmalar.length" baslik="Ayırtmalarım" alt-baslik="Son 30 gün">
    <p v-if="ayirtmalar.length > gosterilenAyirtmalar.length" class="mb-2 text-xs text-soluk">
      En yeni {{ gosterilenAyirtmalar.length }} kayıt gösteriliyor (toplam {{ ayirtmalar.length }}).
    </p>
    <ul class="divide-y divide-cizgi">
      <li v-for="a in gosterilenAyirtmalar" :key="a.ayirtmaKodu" class="py-3 text-sm">
        <div class="flex items-start justify-between gap-2">
          <div>
            <p class="font-medium">{{ a.ilacAd || a.barkod }}</p>
            <p class="text-xs text-soluk">{{ a.eczaneAd || a.eczaneKodu }} · {{ a.adet }} adet · {{ a.ayirtmaKodu }}</p>
          </div>
          <Rozet :durum="a.durum" />
        </div>
        <p v-if="AKTIF_AYIRTMA.includes(a.durum)" class="mt-1 text-xs" :class="kalanDk(a) <= 10 ? 'text-uyari' : 'text-soluk'">
          {{ kalanDk(a) }} dk kaldı
        </p>
        <div v-if="AKTIF_AYIRTMA.includes(a.durum)" class="mt-2">
          <Buton v-if="iptalOnay !== a.ayirtmaKodu" tur="hayalet" class="!px-3 !py-1 text-xs" @click="iptalOnay = a.ayirtmaKodu">İptal et</Buton>
          <div v-else class="flex flex-wrap items-center gap-2 text-xs">
            <span>Ayırtma iptal edilsin mi?</span>
            <Buton class="!px-3 !py-1 text-xs" @click="iptal(a.ayirtmaKodu)">Evet, iptal et</Buton>
            <Buton tur="ikincil" class="!px-3 !py-1 text-xs" @click="iptalOnay = ''">Vazgeç</Buton>
          </div>
        </div>
      </li>
    </ul>
  </Kart>

  <Kart v-if="!eczaci && haberler.length" baslik="Haber ver kayıtlarım">
    <ul class="divide-y divide-cizgi text-sm">
      <li v-for="h in haberler" :key="h.haberVerId" class="flex items-center justify-between py-2">
        <span>{{ h.ilacAd || h.barkod }} · {{ h.il }} {{ h.ilce || '' }} · {{ h.durum }}</span>
        <button v-if="h.durum === 'AKTIF'" type="button" class="text-xs text-hata" @click="haberIptal(h.haberVerId)">İptal</button>
      </li>
    </ul>
  </Kart>

  <Kart baslik="Karşılanmayan talep listesi" alt-baslik="İl / ilçe bazında stokta bulunamayan ilaçlar">
    <p class="mb-3 text-sm text-soluk">Bu kayıtlar il / ilçe bazında bir listedir. Karşılanmayan talep kaydı için ilçe gerekir; ilçe boşken talep yazılmaz.</p>
    <div class="mb-3 grid grid-cols-2 gap-2">
      <input v-model="il" placeholder="İl" class="rounded-xl border border-cizgi px-3 py-2 text-sm" />
      <input v-model="ilce" placeholder="İlçe" class="rounded-xl border border-cizgi px-3 py-2 text-sm" />
    </div>
    <p v-if="!ilce.trim()" class="mb-3 text-sm text-uyari">İlçe yazılmadı. Stok sorgusunda karşılanmayan talep bu yüzden kaydedilmez.</p>
    <Buton tur="ikincil" tam-genislik @click="haritaYukle">Listeyi getir</Buton>
    <TalepHaritasi v-if="harita?.talepler?.length" class="mt-3" :talepler="harita.talepler" />
    <ul v-if="harita?.talepler?.length" class="mt-3 divide-y divide-cizgi text-sm">
      <li v-for="t in harita.talepler" :key="`${t.il}-${t.ilce}-${t.ilacId}`" class="py-2">
        <p class="font-medium">{{ t.ilacAd }}</p>
        <p class="text-xs text-soluk">{{ t.il }} / {{ t.ilce }} · {{ t.karsilanmayanSayisi }} karşılanmayan</p>
      </li>
    </ul>
    <BosDurum v-else-if="harita" mesaj="Bu bölgede kayıtlı karşılanmayan talep yok." />
  </Kart>
  </template>
</template>
