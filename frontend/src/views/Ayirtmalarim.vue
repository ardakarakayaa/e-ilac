<script setup>
// Hastanın İlaçRadar ayırtmaları (GET /api/ilacradar/ayirtmalarim): durum, kalan süre, iptal.
// Eczacı onaylayınca / süre dolunca durum değişir; liste periyodik yenilenir.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import Kart from '../components/Kart.vue'
import Buton from '../components/Buton.vue'
import Rozet from '../components/Rozet.vue'
import BosDurum from '../components/BosDurum.vue'
import { oturumVar } from '../api/istemci'
import { ayirtmaIptal, hastaAyirtmalari } from '../api/radar'

const YENILEME_SANIYE = 15
const liste = ref([])
const yukleniyor = ref(false)
const hata = ref('')
const not = ref('')
const iptalOnay = ref('') // iptali onay bekleyen ayırtma kodu
const simdi = ref(Date.now())
let zamanlayici = null
let sayac = 0

const AKTIF = ['BEKLIYOR', 'ONAYLANDI']
const aciklama = {
  BEKLIYOR: 'Eczacının onayı bekleniyor.',
  ONAYLANDI: 'Eczacı onayladı, süre içinde eczaneden teslim al.',
  TESLIM_EDILDI: 'İlaç teslim edildi.',
  IPTAL: 'İptal edildi veya eczacı reddetti.',
  SURESI_DOLDU: 'Süre doldu, ayırtma kapandı.',
}

const hatalar = {
  401: 'Oturum bulunamadı, giriş yapman gerekiyor.',
  403: 'Bu hastanın ayırtmalarını görme yetkin yok.',
}

async function yukle(sessiz = false) {
  if (!oturumVar()) return
  if (!sessiz) yukleniyor.value = true
  try {
    liste.value = (await hastaAyirtmalari())?.ayirtmalar ?? []
    hata.value = ''
  } catch (e) {
    hata.value = hatalar[e.durum] ?? e.mesaj ?? 'Ayırtmalar alınamadı.'
  } finally {
    yukleniyor.value = false
  }
}

// Kalan süre bitiş zamanından hesaplanır (saniye saniye akar); sunucudaki kalanDakika yedek
function kalan(a) {
  if (!AKTIF.includes(a.durum)) return 0
  const bitis = Date.parse(a.bitisZamani)
  return Number.isNaN(bitis) ? a.kalanDakika : Math.max(0, Math.ceil((bitis - simdi.value) / 60000))
}

const zaman = (iso) => new Date(iso).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

const suresiBitenVar = computed(() => liste.value.some((a) => AKTIF.includes(a.durum) && kalan(a) === 0))

async function iptalEt(kod) {
  not.value = ''
  try {
    await ayirtmaIptal(kod)
    not.value = `${kod} iptal edildi.`
  } catch (e) {
    not.value = e.durum === 409 ? 'Ayırtma artık iptal edilemez; durumu değişmiş.' : (hatalar[e.durum] ?? e.mesaj ?? 'İptal edilemedi.')
  } finally {
    iptalOnay.value = ''
    await yukle(true)
  }
}

onMounted(() => {
  yukle()
  zamanlayici = setInterval(() => {
    simdi.value = Date.now()
    sayac += 1
    // süre dolduysa hemen, aksi halde periyodik olarak sunucudan güncel durumu al (süre bitince sunucu SURESI_DOLDU yapar)
    if (sayac % YENILEME_SANIYE === 0 || (suresiBitenVar.value && sayac % 3 === 0)) yukle(true)
  }, 1000)
})
onBeforeUnmount(() => clearInterval(zamanlayici))
</script>

<template>
  <Kart v-if="!oturumVar()">
    <BosDurum ikon="saat" mesaj="Ayırtmalarını görmek için Profil’den giriş yap." />
  </Kart>

  <template v-else>
    <p v-if="hata" class="text-sm text-hata">{{ hata }}</p>
    <p v-if="not" class="text-sm text-ana-koyu">{{ not }}</p>

    <Kart v-if="yukleniyor && !liste.length">
      <p class="py-6 text-center text-sm text-soluk">Yükleniyor…</p>
    </Kart>
    <Kart v-else-if="!liste.length && !hata">
      <BosDurum ikon="saat" mesaj="Son 30 günde ayırtma yok.">
        <RouterLink to="/ilac" class="text-sm font-medium text-ana">İlaç ara ve ayırt →</RouterLink>
      </BosDurum>
    </Kart>

    <Kart v-for="a in liste" :key="a.ayirtmaKodu" :baslik="a.ilacAd" :alt-baslik="`${a.eczaneAd} · ${a.adet} adet`">
      <div class="flex items-center justify-between gap-2">
        <Rozet :durum="a.durum" />
        <span v-if="AKTIF.includes(a.durum)" class="text-sm font-medium" :class="kalan(a) <= 10 ? 'text-uyari' : 'text-ana-koyu'">
          {{ kalan(a) }} dk kaldı
        </span>
        <span v-else class="text-xs text-soluk">{{ zaman(a.baslangicZamani) }}</span>
      </div>
      <p class="mt-2 text-sm text-soluk">{{ aciklama[a.durum] }}</p>
      <p class="mt-1 text-xs text-soluk">Kod: {{ a.ayirtmaKodu }} · {{ zaman(a.baslangicZamani) }}</p>
      <div v-if="AKTIF.includes(a.durum)" class="mt-3">
        <Buton v-if="iptalOnay !== a.ayirtmaKodu" tur="hayalet" class="!px-3 !py-1.5" @click="iptalOnay = a.ayirtmaKodu">İptal et</Buton>
        <div v-else class="flex items-center gap-2 text-sm">
          <span>Ayırtma iptal edilsin mi?</span>
          <Buton class="!px-3 !py-1.5" @click="iptalEt(a.ayirtmaKodu)">Evet, iptal et</Buton>
          <Buton tur="ikincil" class="!px-3 !py-1.5" @click="iptalOnay = ''">Vazgeç</Buton>
        </div>
      </div>
    </Kart>
  </template>
</template>
