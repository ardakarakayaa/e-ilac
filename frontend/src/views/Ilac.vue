<script setup>
import { ref } from 'vue'
import Kart from '../components/Kart.vue'
import Buton from '../components/Buton.vue'
import BosDurum from '../components/BosDurum.vue'
import SekmeGrubu from '../components/SekmeGrubu.vue'
import EczaneHaritasi from '../components/EczaneHaritasi.vue'
import { oturumVar, apiTaban } from '../api/istemci'
import { barkodOku, ilacAra, ilacOzeti } from '../api/tanima'
import { ilacAyirt, muadilOner, stokSorgula } from '../api/radar'

const barkod = ref('8699514010103')
const ad = ref('')
const il = ref('Manisa')
const ilce = ref('')
const hata = ref('')
const sonuc = ref(null)
const ozet = ref(null)
const arama = ref([])
const stok = ref(null)
const muadil = ref(null)
const not = ref('')
const ayirtmaBasarili = ref(false)
const gorunum = ref('liste') // liste | harita

const kameraAdresi = () => `${apiTaban() || ''}/api/ilac-tanima/kamera`

async function tani() {
  hata.value = ''
  ozet.value = null
  stok.value = null
  muadil.value = null
  try {
    sonuc.value = await barkodOku(barkod.value.trim())
  } catch (e) {
    sonuc.value = null
    hata.value = e.durum === 401 ? 'Giriş yapman gerekiyor.' : (e.mesaj || 'İlaç bulunamadı.')
    return
  }
  // Prospektüs özeti yoksa ilaç sonucu (stok/muadil) yine de gösterilir
  try {
    if (sonuc.value.ilac?.ilacId) ozet.value = await ilacOzeti(sonuc.value.ilac.ilacId)
  } catch (e) {
    hata.value = e.mesaj || 'Prospektüs özeti alınamadı.'
  }
}

async function ara() {
  hata.value = ''
  try {
    const y = await ilacAra(ad.value.trim())
    arama.value = y.ilaclar ?? y.sonuclar ?? (Array.isArray(y) ? y : [])
  } catch (e) {
    hata.value = e.mesaj || 'Arama yapılamadı.'
  }
}

async function stokBak() {
  hata.value = ''
  try {
    stok.value = await stokSorgula(barkod.value.trim(), il.value.trim(), ilce.value.trim())
  } catch (e) {
    stok.value = null
    hata.value = e.mesaj || 'Stok sorgulanamadı.'
  }
}

async function muadilBak() {
  try {
    muadil.value = await muadilOner(barkod.value.trim(), il.value.trim())
  } catch (e) {
    hata.value = e.mesaj || 'Muadil alınamadı.'
  }
}

async function ayirt(eczaneKodu) {
  ayirtmaBasarili.value = false
  try {
    const c = await ilacAyirt(barkod.value.trim(), eczaneKodu)
    not.value = c.mesaj || `Ayırtma alındı: ${c.ayirtmaKodu || c.kod || ''} (eczacı onayını bekliyor, 60 dk geçerli)`
    ayirtmaBasarili.value = true
  } catch (e) {
    not.value = e.durum === 401 ? 'Ayırtmak için giriş yapman gerekiyor.' : (e.mesaj || 'Ayırtma yapılamadı.')
  }
}

function sesliOku() {
  if (!ozet.value?.sesliMetin || !window.speechSynthesis) return
  const u = new SpeechSynthesisUtterance(ozet.value.sesliMetin)
  u.lang = 'tr-TR'
  window.speechSynthesis.cancel()
  window.speechSynthesis.speak(u)
}

async function adaySec(ilac) {
  barkod.value = ilac.barkod
  await tani()
}
</script>

<template>
  <Kart baslik="İlaç tanıma" alt-baslik="Barkod, ad veya kamera sayfası">
    <p v-if="!oturumVar()" class="mb-3 text-sm text-soluk">Tanıma ve stok için Profil’den giriş yap.</p>
    <form class="space-y-3" @submit.prevent="tani">
      <input v-model="barkod" inputmode="numeric" placeholder="Barkod" class="w-full rounded-xl border border-gray-200 px-3 py-2.5" />
      <Buton type="submit" tam-genislik>Barkodu tanı</Buton>
    </form>
    <form class="mt-3 flex gap-2" @submit.prevent="ara">
      <input v-model="ad" placeholder="İlaç adı" class="flex-1 rounded-xl border border-gray-200 px-3 py-2.5" />
      <Buton type="submit" tur="ikincil">Ara</Buton>
    </form>
    <a :href="kameraAdresi()" target="_blank" class="mt-3 inline-block text-sm font-medium text-ana">Kamera ile tara →</a>
    <p v-if="hata" class="mt-2 text-sm text-hata">{{ hata }}</p>
    <p v-if="not" class="mt-2 text-sm text-ana-koyu">{{ not }}</p>
    <RouterLink v-if="ayirtmaBasarili" to="/ayirtmalarim" class="mt-1 inline-block text-sm font-medium text-ana">Ayırtmalarım’da gör →</RouterLink>
  </Kart>

  <Kart v-if="arama.length" baslik="Arama sonuçları">
    <ul class="divide-y divide-gray-100">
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
      <Buton tur="ikincil" @click="stokBak">Stok sor</Buton>
      <Buton tur="ikincil" @click="muadilBak">Muadil</Buton>
    </div>
    <div class="mt-3 grid grid-cols-2 gap-2">
      <input v-model="il" placeholder="İl" class="rounded-xl border border-gray-200 px-3 py-2 text-sm" />
      <input v-model="ilce" placeholder="İlçe" class="rounded-xl border border-gray-200 px-3 py-2 text-sm" />
    </div>
  </Kart>

  <Kart v-if="ozet" baslik="Prospektüs özeti" :alt-baslik="ozet.kaynak?.aciklama">
    <p class="text-sm">{{ ozet.ozet?.neIcinKullanilir }}</p>
    <p class="mt-2 text-sm text-soluk">{{ ozet.ozet?.nasilKullanilir }}</p>
    <Buton class="mt-3" tur="ikincil" @click="sesliOku">Sesli oku</Buton>
  </Kart>

  <Kart v-if="stok" baslik="Eczane stoğu" :alt-baslik="stok.ilac?.ad">
    <template v-if="stok.eczaneler?.length">
      <SekmeGrubu v-model="gorunum" class="mb-3" :sekmeler="[{ deger: 'liste', etiket: 'Liste' }, { deger: 'harita', etiket: 'Harita' }]" />
      <ul v-if="gorunum === 'liste'" class="divide-y divide-gray-100">
        <li v-for="e in stok.eczaneler" :key="e.eczaneKodu" class="flex items-center justify-between gap-2 py-2 text-sm">
          <div>
            <p class="font-medium">{{ e.ad }}</p>
            <p class="text-xs text-soluk">{{ e.ilce }} · {{ e.adet }} adet <span v-if="e.nobetciMi">· nöbetçi</span></p>
          </div>
          <Buton v-if="e.adet > 0" tur="ikincil" class="!px-3 !py-1 text-xs" @click="ayirt(e.eczaneKodu)">Ayırt</Buton>
        </li>
      </ul>
      <EczaneHaritasi v-else :eczaneler="stok.eczaneler" @ayirt="ayirt" />
    </template>
    <BosDurum v-else mesaj="Bu ilde stok yok." />
  </Kart>

  <Kart v-if="muadil?.muadiller?.length" baslik="Muadiller">
    <ul class="space-y-2 text-sm">
      <li v-for="m in muadil.muadiller" :key="m.barkod">{{ m.ad }} · {{ m.eczaneler?.length || 0 }} eczane</li>
    </ul>
  </Kart>
</template>
