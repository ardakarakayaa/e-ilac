<script setup>
import { onUnmounted, ref } from 'vue'
import Buton from './Buton.vue'
import { gorselTani, kodOku } from '../api/tanima'

const emit = defineEmits(['sonuc', 'hata'])

const video = ref(null)
const acik = ref(false)
const durum = ref('')
const mesgul = ref(false)
let akis = null
let tarama = null
let dedektor = null

function durdur() {
  clearInterval(tarama)
  tarama = null
  akis?.getTracks().forEach((t) => t.stop())
  akis = null
  acik.value = false
}

onUnmounted(durdur)

function kucult(kaynak, en, boy) {
  const oran = Math.min(1, 1600 / Math.max(en, boy))
  const tuval = document.createElement('canvas')
  tuval.width = Math.round(en * oran)
  tuval.height = Math.round(boy * oran)
  tuval.getContext('2d').drawImage(kaynak, 0, 0, tuval.width, tuval.height)
  return tuval.toDataURL('image/jpeg', 0.85)
}

async function isle(istek, mesaj) {
  if (mesgul.value) return
  mesgul.value = true
  durum.value = mesaj
  try {
    const r = await istek()
    durum.value = ''
    durdur()
    emit('sonuc', r)
  } catch (e) {
    durum.value = e.mesaj || e.message || 'Tanıma başarısız.'
    emit('hata', durum.value)
  } finally {
    setTimeout(() => { mesgul.value = false }, 1200)
  }
}

async function tara() {
  if (mesgul.value || !dedektor || !video.value || video.value.readyState < 2) return
  try {
    const bulunan = await dedektor.detect(video.value)
    const kod = bulunan.find((b) => b.rawValue)?.rawValue
    if (kod) {
      navigator.vibrate?.(80)
      await isle(() => kodOku(kod), 'Kod okundu, ilaç aranıyor…')
    }
  } catch { /* sonraki kare */ }
}

async function kameraAc() {
  durum.value = ''
  if (!navigator.mediaDevices?.getUserMedia) {
    durum.value = 'Bu tarayıcı kameraya erişemiyor. Fotoğraf seç veya barkodu yaz.'
    return
  }
  try {
    akis = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
  } catch {
    durum.value = 'Kamera izni verilmedi.'
    return
  }
  acik.value = true
  await new Promise((c) => requestAnimationFrame(c))
  video.value.srcObject = akis
  await video.value.play()
  if ('BarcodeDetector' in window) {
    const istenen = ['data_matrix', 'ean_13', 'ean_8', 'upc_a', 'qr_code', 'code_128']
    const destek = await BarcodeDetector.getSupportedFormats().catch(() => [])
    const bicimler = istenen.filter((b) => destek.includes(b))
    if (bicimler.length) {
      dedektor = new BarcodeDetector({ formats: bicimler })
      durum.value = 'Barkodu veya karekodu çerçeveye getir.'
      tarama = setInterval(tara, 300)
      return
    }
  }
  durum.value = 'Cihaz barkodu okuyamıyor. Fotoğraf çek ve tanı.'
}

function fotoCek() {
  const v = video.value
  if (!v?.videoWidth) return
  isle(() => gorselTani(kucult(v, v.videoWidth, v.videoHeight)), 'Fotoğraf inceleniyor…')
}

function fotoSec(ev) {
  const dosya = ev.target.files?.[0]
  if (!dosya) return
  const resim = new Image()
  resim.onload = () => {
    isle(() => gorselTani(kucult(resim, resim.naturalWidth, resim.naturalHeight)), 'Fotoğraf inceleniyor…')
    URL.revokeObjectURL(resim.src)
  }
  resim.src = URL.createObjectURL(dosya)
  ev.target.value = ''
}
</script>

<template>
  <div class="space-y-2">
    <div v-if="acik" class="relative overflow-hidden rounded-xl bg-black">
      <video ref="video" class="aspect-[3/4] max-h-72 w-full object-cover" playsinline muted />
    </div>
    <div class="grid grid-cols-2 gap-2">
      <Buton v-if="!acik" type="button" @click="kameraAc">Kamerayı aç</Buton>
      <Buton v-else type="button" tur="ikincil" @click="durdur">Durdur</Buton>
      <Buton type="button" tur="ikincil" :disabled="!acik" @click="fotoCek">Fotoğraf çek</Buton>
    </div>
    <label class="block text-sm text-ana">
      Fotoğraf seç
      <input type="file" accept="image/*" capture="environment" class="mt-1 block w-full text-xs" @change="fotoSec" />
    </label>
    <p v-if="durum" class="text-sm text-soluk">{{ durum }}</p>
  </div>
</template>
