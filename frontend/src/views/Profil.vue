<script setup>
import { ref, onMounted } from 'vue'
import Kart from '../components/Kart.vue'
import Buton from '../components/Buton.vue'
import { girisYap, cikisYap, aktifKullanici, apiGet, seciliHastaId, hastaSec } from '../api/istemci'

const kullanici = ref(aktifKullanici())
const eposta = ref('')
const sifre = ref('')
const hata = ref('')
const yukleniyor = ref(false)
const hastalar = ref([])
const hasta = ref(seciliHastaId())
const hastaYukleniyor = ref(false)
const hastaHata = ref('')

// GET /api/auth/hastalar: kullanıcının erişebildiği hastalar (hastaId ≠ kullaniciId olabilir)
async function hastalariGetir() {
  hastaYukleniyor.value = true
  hastaHata.value = ''
  try {
    const y = await apiGet('/api/auth/hastalar')
    hastalar.value = (Array.isArray(y) ? y : y?.hastalar ?? []).map((h) => ({
      id: String(h.hastaId ?? h.HastaId),
      ad: h.adSoyad ?? h.AdSoyad ?? [h.ad ?? h.Ad, h.soyad ?? h.Soyad].filter(Boolean).join(' '),
    }))
    if (!hasta.value && hastalar.value.length === 1) secimDegisti(hastalar.value[0].id)
  } catch (e) {
    hastalar.value = []
    hastaHata.value = e.mesaj || 'Hasta listesi alınamadı. Gateway ve kimlik servisi açık mı?'
  } finally {
    hastaYukleniyor.value = false
  }
}

async function gonder() {
  hata.value = ''
  yukleniyor.value = true
  try {
    await girisYap(eposta.value, sifre.value)
    kullanici.value = aktifKullanici()
    sifre.value = ''
    await hastalariGetir()
  } catch (e) {
    hata.value = e.durum === 401 ? 'E-posta veya şifre hatalı.' : 'Sunucuya bağlanılamadı. Gateway açık mı?'
  } finally {
    yukleniyor.value = false
  }
}

function secimDegisti(id) {
  hasta.value = id
  hastaSec(id)
}

function cikis() {
  cikisYap()
  kullanici.value = null
  hastalar.value = []
  hasta.value = ''
}

onMounted(() => kullanici.value && hastalariGetir())
</script>

<template>
  <Kart v-if="!kullanici" baslik="Giriş yap" alt-baslik="e-İlaç hesabınla giriş yap">
    <form class="space-y-3" @submit.prevent="gonder">
      <input v-model="eposta" type="email" required autocomplete="username" placeholder="E-posta"
        class="w-full rounded-xl border border-cizgi px-4 py-3 outline-none focus:border-ana" />
      <input v-model="sifre" type="password" required autocomplete="current-password" placeholder="Şifre"
        class="w-full rounded-xl border border-cizgi px-4 py-3 outline-none focus:border-ana" />
      <p v-if="hata" class="text-sm text-hata">{{ hata }}</p>
      <Buton tam-genislik type="submit" :disabled="yukleniyor">{{ yukleniyor ? 'Giriş yapılıyor…' : 'Giriş yap' }}</Buton>
    </form>
    <p class="mt-3 text-xs text-soluk">Demo: ayse@ · mehmet@ · dr.can@ · admin@ · eczaci@ — şifre Demo123!</p>
  </Kart>

  <template v-else>
    <Kart :baslik="kullanici.ad" :alt-baslik="`Rol: ${kullanici.rol}`">
      <Buton tur="ikincil" tam-genislik @click="cikis">Çıkış yap</Buton>
    </Kart>

    <Kart baslik="Takip edilen hasta" alt-baslik="Takvim, takip, ölçüm ve rapor bu hastaya göre gelir">
      <p v-if="hastaYukleniyor" class="text-sm text-soluk">Hasta listesi yükleniyor…</p>
      <select v-else-if="hastalar.length" :value="hasta" @change="secimDegisti($event.target.value)"
        class="w-full rounded-xl border border-cizgi bg-yuzey px-4 py-3">
        <option value="">Tüm hastalarım</option>
        <option v-for="h in hastalar" :key="h.id" :value="h.id">{{ h.ad }}</option>
      </select>
      <p v-else class="text-sm text-soluk">{{ hastaHata || (kullanici.rol === 'ECZACI' ? 'Eczacı hesabında hasta takibi yok. Ayırtma kuyruğu İlaç sekmesinde.' : 'Takip edilen hasta yok.') }}</p>
    </Kart>
  </template>
</template>
