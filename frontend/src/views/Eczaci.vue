<script setup>
// Eczacı paneli (ECZACI rolü): eczanenin bekleyen/onaylı ayırtmaları ve karşılanamayan talep haritası.
import { onBeforeUnmount, onMounted, ref } from 'vue'
import Kart from '../components/Kart.vue'
import Buton from '../components/Buton.vue'
import Rozet from '../components/Rozet.vue'
import BosDurum from '../components/BosDurum.vue'
import SekmeGrubu from '../components/SekmeGrubu.vue'
import TalepHaritasi from '../components/TalepHaritasi.vue'
import { eczaciMi, oturumVar } from '../api/istemci'
import { eczaneAyirtmalari, onayla, reddet, talepHaritasi, teslim } from '../api/radar'

const sekme = ref('ayirtmalar') // ayirtmalar | talep
const ayirtmalar = ref([])
const hata = ref('')
const not = ref('')
const islemde = ref('') // işlem süren ayırtma kodu
const il = ref('Manisa')
const talepler = ref(null)
const talepHata = ref('')
let zamanlayici = null

const islemler = { onayla: [onayla, 'onaylandı'], reddet: [reddet, 'reddedildi'], teslim: [teslim, 'teslim edildi'] }

// Servis hata kodları -> anlaşılır Türkçe
function hataMetni(e) {
  if (e.durum === 401) return 'Oturum bulunamadı, tekrar giriş yap.'
  if (e.durum === 403) return 'Bu işlem için yetkin yok: ayırtma, çalıştığın eczaneye ait değil veya hesabın eczacı olarak bu eczaneye bağlı değil.'
  if (e.durum === 404) return 'Ayırtma bulunamadı.'
  if (e.durum === 409) return 'Ayırtmanın durumu bu işleme uygun değil (süresi dolmuş veya başka bir eczacı işlem yapmış olabilir). Liste yenilendi.'
  if (e.durum === 503) return 'Servise şu an ulaşılamıyor, biraz sonra tekrar dene.'
  return e.mesaj ?? 'İşlem yapılamadı.'
}

async function yukle(sessiz = false) {
  if (!eczaciMi()) return
  try {
    ayirtmalar.value = (await eczaneAyirtmalari())?.ayirtmalar ?? []
    if (!sessiz) hata.value = ''
  } catch (e) {
    hata.value = hataMetni(e)
  }
}

async function islemYap(ad, kod) {
  not.value = ''
  hata.value = ''
  islemde.value = kod
  try {
    const [cagri, sonuc] = islemler[ad]
    await cagri(kod)
    not.value = `${kod} ${sonuc}.`
  } catch (e) {
    hata.value = hataMetni(e)
  } finally {
    islemde.value = ''
    await yukle(true)
  }
}

async function talepGetir() {
  talepHata.value = ''
  try {
    talepler.value = (await talepHaritasi(il.value.trim()))?.talepler ?? []
  } catch (e) {
    talepler.value = null
    talepHata.value = e.durum === 401 ? 'Oturum bulunamadı, tekrar giriş yap.' : (e.mesaj ?? 'Talep haritası alınamadı.')
  }
}

const zaman = (iso) => new Date(iso).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })

onMounted(() => {
  yukle()
  talepGetir()
  zamanlayici = setInterval(() => yukle(true), 15000)
})
onBeforeUnmount(() => clearInterval(zamanlayici))
</script>

<template>
  <Kart v-if="!oturumVar() || !eczaciMi()">
    <BosDurum ikon="eczane" mesaj="Bu ekran yalnız eczacı hesabı içindir. Profil’den eczacı olarak giriş yap." />
  </Kart>

  <template v-else>
    <SekmeGrubu v-model="sekme" :sekmeler="[{ deger: 'ayirtmalar', etiket: 'Ayırtmalar' }, { deger: 'talep', etiket: 'Talep haritası' }]" />

    <template v-if="sekme === 'ayirtmalar'">
      <p v-if="hata" class="text-sm text-hata">{{ hata }}</p>
      <p v-if="not" class="text-sm text-ana-koyu">{{ not }}</p>

      <Kart v-if="!ayirtmalar.length && !hata">
        <BosDurum ikon="saat" mesaj="Bekleyen veya onaylı ayırtma yok." />
      </Kart>

      <Kart v-for="a in ayirtmalar" :key="a.ayirtmaKodu" :baslik="a.ilacAd" :alt-baslik="`${a.adet} adet · Hasta #${a.hastaId}`">
        <div class="flex items-center justify-between gap-2">
          <Rozet :durum="a.durum" />
          <span class="text-sm" :class="a.kalanDakika <= 10 ? 'text-uyari' : 'text-soluk'">{{ a.kalanDakika }} dk kaldı · bitiş {{ zaman(a.bitisZamani) }}</span>
        </div>
        <p class="mt-1 text-xs text-soluk">Kod: {{ a.ayirtmaKodu }}</p>
        <div class="mt-3 flex flex-wrap gap-2">
          <Buton v-if="a.durum === 'BEKLIYOR'" class="!px-3 !py-1.5" :disabled="islemde === a.ayirtmaKodu" @click="islemYap('onayla', a.ayirtmaKodu)">Onayla</Buton>
          <Buton v-if="a.durum === 'ONAYLANDI'" class="!px-3 !py-1.5" :disabled="islemde === a.ayirtmaKodu" @click="islemYap('teslim', a.ayirtmaKodu)">Teslim et</Buton>
          <Buton tur="ikincil" class="!px-3 !py-1.5" :disabled="islemde === a.ayirtmaKodu" @click="islemYap('reddet', a.ayirtmaKodu)">Reddet</Buton>
        </div>
      </Kart>
    </template>

    <template v-else>
      <Kart baslik="Karşılanamayan talepler" alt-baslik="İl seç; stoksuz kalan aramalar ilçe ve ilaç bazında">
        <form class="flex gap-2" @submit.prevent="talepGetir">
          <input v-model="il" placeholder="İl (boş: tüm iller)" class="flex-1 rounded-xl border border-gray-200 px-3 py-2.5" />
          <Buton type="submit" tur="ikincil">Göster</Buton>
        </form>
        <p v-if="talepHata" class="mt-2 text-sm text-hata">{{ talepHata }}</p>
      </Kart>

      <template v-if="talepler">
        <Kart v-if="talepler.length" baslik="Harita">
          <TalepHaritasi :talepler="talepler" />
        </Kart>
        <Kart baslik="İlçe ve ilaç tablosu">
          <div v-if="talepler.length" class="overflow-x-auto">
            <table class="w-full text-left text-sm">
              <thead class="text-xs text-soluk">
                <tr><th class="py-1 pr-2">İlçe</th><th class="py-1 pr-2">İlaç</th><th class="py-1 pr-2 text-right">Talep</th><th class="py-1 text-right">Karşılanmayan</th></tr>
              </thead>
              <tbody class="divide-y divide-gray-100">
                <tr v-for="t in talepler" :key="`${t.il}-${t.ilce}-${t.ilacId}`">
                  <td class="py-1.5 pr-2">{{ t.ilce }}<span v-if="!il.trim()" class="text-xs text-soluk"> · {{ t.il }}</span></td>
                  <td class="py-1.5 pr-2">{{ t.ilacAd }}</td>
                  <td class="py-1.5 pr-2 text-right">{{ t.talepSayisi }}</td>
                  <td class="py-1.5 text-right font-medium">{{ t.karsilanmayanSayisi }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <BosDurum v-else ikon="grafik" mesaj="Bu il için karşılanamayan talep kaydı yok." />
        </Kart>
      </template>
    </template>
  </template>
</template>
