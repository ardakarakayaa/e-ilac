<script setup>
import { ref, onMounted } from 'vue'
import SifreAlani from '../components/SifreAlani.vue'
import Kart from '../components/Kart.vue'
import Buton from '../components/Buton.vue'
import Logo from '../components/Logo.vue'
import ProfilOzeti from '../components/ProfilOzeti.vue'
import { bildir } from '../yardimci/anlik'
import { girisYap, kayitOl, sifreUnuttum, sifreSifirla, cikisYap, aktifKullanici, apiGet, seciliHastaId, hastaSec } from '../api/istemci'

const kullanici = ref(aktifKullanici())
const mod = ref('giris') // giris | kayit | unuttum | sifirla
const eposta = ref('')
const sifre = ref('')
const sifreTekrar = ref('')
const ad = ref('')
const soyad = ref('')
const dogumTarihi = ref('')
const telefon = ref('')
const kod = ref('')
const yerelKod = ref('')
const hata = ref('')
const bilgi = ref('')
const yukleniyor = ref(false)
const hastalar = ref([])
const hasta = ref(seciliHastaId())
const hastaYukleniyor = ref(false)
const hastaHata = ref('')

async function hastalariGetir() {
  hastaYukleniyor.value = true
  hastaHata.value = ''
  try {
    const y = await apiGet('/api/auth/hastalar')
    hastalar.value = (Array.isArray(y) ? y : y?.hastalar ?? []).map((h) => {
      const ad = h.adSoyad ?? h.AdSoyad ?? [h.ad ?? h.Ad, h.soyad ?? h.Soyad].filter(Boolean).join(' ')
      const iliski = h.iliski ?? h.Iliski
      return {
        id: String(h.hastaId ?? h.HastaId),
        ad,
        yas: h.yas,
        iliski,
      }
    })
    const kendi = hastalar.value.find((h) => h.iliski === 'KENDISI')
    if (!hasta.value && hastalar.value.length === 1) secimDegisti(hastalar.value[0].id)
    else if (!hasta.value && kendi) secimDegisti(kendi.id)
    else if (!hasta.value && ['YAKIN', 'DOKTOR'].includes(kullanici.value?.rol) && hastalar.value[0]) secimDegisti(hastalar.value[0].id)
  } catch (e) {
    hastalar.value = []
    hastaHata.value = e.mesaj || 'Hasta listesi alınamadı. Gateway ve kimlik servisi açık mı?'
  } finally {
    hastaYukleniyor.value = false
  }
}

function modaGec(yeni) {
  mod.value = yeni
  hata.value = ''
  bilgi.value = ''
  sifre.value = ''
  sifreTekrar.value = ''
}

async function gonder() {
  hata.value = ''
  bilgi.value = ''
  yukleniyor.value = true
  try {
    await girisYap(eposta.value, sifre.value)
    kullanici.value = aktifKullanici()
    sifre.value = ''
    await hastalariGetir()
  } catch (e) {
    hata.value = e.durum === 401 ? 'E-posta veya şifre hatalı.' : (e.mesaj || 'Sunucuya bağlanılamadı. Gateway açık mı?')
  } finally {
    yukleniyor.value = false
  }
}

async function kayitGonder() {
  hata.value = ''
  if (sifre.value !== sifreTekrar.value) {
    hata.value = 'Şifreler eşleşmiyor.'
    return
  }
  yukleniyor.value = true
  try {
    await kayitOl({
      ad: ad.value.trim(),
      soyad: soyad.value.trim(),
      eposta: eposta.value.trim(),
      sifre: sifre.value,
      dogumTarihi: dogumTarihi.value,
      ...(telefon.value.trim() ? { telefon: telefon.value.trim() } : {}),
    })
    kullanici.value = aktifKullanici()
    sifre.value = ''
    await hastalariGetir()
  } catch (e) {
    hata.value = e.durum === 409 ? 'Bu e-posta ile kayıtlı bir hesap var.' : (e.mesaj || 'Kayıt yapılamadı.')
  } finally {
    yukleniyor.value = false
  }
}

async function unuttumGonder() {
  hata.value = ''
  bilgi.value = ''
  yerelKod.value = ''
  yukleniyor.value = true
  try {
    const c = await sifreUnuttum(eposta.value.trim())
    bilgi.value = c.mesaj || 'Sıfırlama kodu oluşturuldu.'
    if (c.kod) {
      yerelKod.value = String(c.kod)
      kod.value = String(c.kod)
      bilgi.value = `Sıfırlama kodun: ${c.kod}`
    } else {
      yerelKod.value = ''
      bilgi.value = 'Bu ortamda kod e-posta ile gitmez. Kayıtlı hesapta kod bir sonraki ekranda görünür; görünmüyorsa e-postayı kontrol et.'
    }
    mod.value = 'sifirla'
  } catch (e) {
    hata.value = e.mesaj || 'Sıfırlama isteği gönderilemedi.'
  } finally {
    yukleniyor.value = false
  }
}

async function sifirlaGonder() {
  hata.value = ''
  if (sifre.value !== sifreTekrar.value) {
    hata.value = 'Şifreler eşleşmiyor.'
    return
  }
  yukleniyor.value = true
  try {
    const c = await sifreSifirla({ eposta: eposta.value.trim(), kod: kod.value.trim(), yeniSifre: sifre.value })
    bilgi.value = c.mesaj || 'Şifren güncellendi.'
    if (kullanici.value) bildir(bilgi.value)
    mod.value = 'giris'
    sifre.value = ''
    sifreTekrar.value = ''
    kod.value = ''
    yerelKod.value = ''
  } catch (e) {
    hata.value = e.mesaj || 'Şifre sıfırlanamadı.'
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
  modaGec('giris')
}

onMounted(() => kullanici.value && hastalariGetir())
</script>

<template>
  <div class="space-y-4">
  <div v-if="!kullanici" class="flex flex-col items-center pt-2">
    <Logo :boyut="80" etiket="e-İlaç" />
    <p class="mt-2 text-lg font-semibold">e-İlaç</p>
  </div>
  <Kart v-if="!kullanici && mod === 'giris'" baslik="Giriş yap" alt-baslik="e-İlaç hesabınla giriş yap">
    <form class="space-y-3" @submit.prevent="gonder">
      <input v-model="eposta" type="email" required autocomplete="username" placeholder="E-posta"
        class="w-full rounded-xl border border-cizgi px-4 py-3 outline-none focus:border-ana" />
      <SifreAlani v-model="sifre" required autocomplete="current-password" placeholder="Şifre"
        class="w-full rounded-xl border border-cizgi px-4 py-3 outline-none focus:border-ana" />
      <p v-if="hata" class="text-sm text-hata">{{ hata }}</p>
      <p v-if="bilgi" class="text-sm text-ana-koyu">{{ bilgi }}</p>
      <Buton tam-genislik type="submit" :disabled="yukleniyor">{{ yukleniyor ? 'Giriş yapılıyor…' : 'Giriş yap' }}</Buton>
    </form>
    <div class="mt-3 grid grid-cols-2 gap-2">
      <Buton tur="ikincil" tam-genislik @click="modaGec('kayit')">Üye ol</Buton>
      <Buton tur="ikincil" tam-genislik @click="modaGec('unuttum')">Şifremi unuttum</Buton>
    </div>
    <p class="mt-3 text-xs text-soluk">Demo: ayse@ · mehmet@ · dr.can@ · admin@ · eczaci@ — şifre Demo123!</p>
  </Kart>

  <Kart v-else-if="!kullanici && mod === 'kayit'" baslik="Üye ol" alt-baslik="Yeni hasta hesabı">
    <form class="space-y-3" @submit.prevent="kayitGonder">
      <div class="grid grid-cols-2 gap-2">
        <input v-model="ad" required maxlength="60" placeholder="Ad" class="rounded-xl border border-cizgi px-3 py-3" />
        <input v-model="soyad" required maxlength="60" placeholder="Soyad" class="rounded-xl border border-cizgi px-3 py-3" />
      </div>
      <input v-model="eposta" type="email" required autocomplete="username" placeholder="E-posta"
        class="w-full rounded-xl border border-cizgi px-4 py-3" />
      <input v-model="dogumTarihi" type="date" required class="w-full rounded-xl border border-cizgi px-4 py-3" />
      <input v-model="telefon" inputmode="tel" placeholder="Telefon (isteğe bağlı)" class="w-full rounded-xl border border-cizgi px-4 py-3" />
      <SifreAlani v-model="sifre" required minlength="8" autocomplete="new-password" placeholder="Şifre (en az 8 karakter)"
        class="w-full rounded-xl border border-cizgi px-4 py-3" />
      <SifreAlani v-model="sifreTekrar" required minlength="8" autocomplete="new-password" placeholder="Şifre tekrar"
        class="w-full rounded-xl border border-cizgi px-4 py-3" />
      <p v-if="hata" class="text-sm text-hata">{{ hata }}</p>
      <Buton tam-genislik type="submit" :disabled="yukleniyor">{{ yukleniyor ? 'Kaydediliyor…' : 'Hesap oluştur' }}</Buton>
    </form>
    <Buton class="mt-3" tur="ikincil" tam-genislik @click="modaGec('giris')">{{ kullanici ? 'Profile dön' : 'Girişe dön' }}</Buton>
  </Kart>

  <Kart v-else-if="mod === 'unuttum'" baslik="Şifremi unuttum" alt-baslik="Kayıtlı e-posta adresini yaz">
    <form class="space-y-3" @submit.prevent="unuttumGonder">
      <input v-model="eposta" type="email" required autocomplete="username" placeholder="E-posta"
        class="w-full rounded-xl border border-cizgi px-4 py-3" />
      <p v-if="hata" class="text-sm text-hata">{{ hata }}</p>
      <Buton tam-genislik type="submit" :disabled="yukleniyor">{{ yukleniyor ? 'Gönderiliyor…' : 'Sıfırlama kodu al' }}</Buton>
    </form>
    <Buton class="mt-3" tur="ikincil" tam-genislik @click="modaGec('giris')">{{ kullanici ? 'Profile dön' : 'Girişe dön' }}</Buton>
  </Kart>

  <Kart v-else-if="mod === 'sifirla'" baslik="Şifre sıfırla" alt-baslik="6 haneli kod ve yeni şifre">
    <p v-if="yerelKod" class="mb-3 rounded-xl bg-ana-acik px-3 py-3 text-sm">
      E-posta gönderimi bu ortamda kapalı. Sıfırlama kodun:
      <strong class="mt-1 block text-2xl tracking-[0.3em]">{{ yerelKod }}</strong>
    </p>
    <p v-else class="mb-3 rounded-xl bg-uyari-acik px-3 py-2 text-sm text-uyari">
      Sıfırlama kodu bu ekranda görünür. Kod yoksa e-posta kayıtlı olmayabilir.
    </p>
    <form class="space-y-3" @submit.prevent="sifirlaGonder">
      <input v-model="eposta" type="email" required placeholder="E-posta" class="w-full rounded-xl border border-cizgi px-4 py-3" />
      <input v-model="kod" inputmode="numeric" required maxlength="6" placeholder="Sıfırlama kodu"
        class="w-full rounded-xl border border-cizgi px-4 py-3" />
      <SifreAlani v-model="sifre" required minlength="8" autocomplete="new-password" placeholder="Yeni şifre"
        class="w-full rounded-xl border border-cizgi px-4 py-3" />
      <SifreAlani v-model="sifreTekrar" required minlength="8" autocomplete="new-password" placeholder="Yeni şifre tekrar"
        class="w-full rounded-xl border border-cizgi px-4 py-3" />
      <p v-if="hata" class="text-sm text-hata">{{ hata }}</p>
      <p v-if="bilgi" class="text-sm text-ana-koyu">{{ bilgi }}</p>
      <Buton tam-genislik type="submit" :disabled="yukleniyor">{{ yukleniyor ? 'Kaydediliyor…' : 'Şifreyi güncelle' }}</Buton>
    </form>
    <Buton class="mt-3" tur="ikincil" tam-genislik @click="modaGec('giris')">{{ kullanici ? 'Profile dön' : 'Girişe dön' }}</Buton>
  </Kart>

  <ProfilOzeti v-else :kullanici="kullanici" :hastalar="hastalar" :secili="hasta"
    :yukleniyor="hastaYukleniyor" :hata="hastaHata" @sec="secimDegisti" @sifre="modaGec('unuttum')" @cikis="cikis" />
  </div>
</template>
