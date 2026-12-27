<script setup>
import { nextTick, onMounted, onUnmounted, ref } from 'vue'
import Buton from './Buton.vue'
import { gorselTani, kodOku } from '../api/tanima'

const emit = defineEmits(['sonuc', 'hata', 'kapat'])

const video = ref(null)
const galeriGirdi = ref(null)
const kameraGirdi = ref(null)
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

async function kodBul(kaynak) {
  if (!dedektor) await dedektorKur()
  if (!dedektor) return ''
  try {
    const bulunan = await dedektor.detect(kaynak)
    return bulunan.find((b) => b.rawValue)?.rawValue || ''
  } catch {
    return ''
  }
}

async function tara() {
  if (mesgul.value || !dedektor || !video.value || video.value.readyState < 2) return
  const kod = await kodBul(video.value)
  if (kod) {
    navigator.vibrate?.(80)
    await isle(() => kodOku(kod), 'Kod okundu, ilaç aranıyor…')
  }
}

async function dedektorKur() {
  const istenen = ['data_matrix', 'ean_13', 'ean_8', 'upc_a', 'qr_code', 'code_128']
  let Detector = window.BarcodeDetector
  if (!Detector) {
    try {
      const modul = await import('barcode-detector/ponyfill')
      modul.prepareZXingModule({
        overrides: {
          locateFile: (dosya, onek) => (String(dosya).endsWith('.wasm') ? '/zxing_reader.wasm' : `${onek || ''}${dosya}`),
        },
      })
      Detector = modul.BarcodeDetector
    } catch {
      Detector = null
    }
  }
  if (!Detector) return false
  const destek = await Detector.getSupportedFormats?.().catch(() => istenen) ?? istenen
  const bicimler = istenen.filter((b) => destek.includes(b))
  if (!bicimler.length) return false
  dedektor = new Detector({ formats: bicimler })
  return true
}

async function kameraAc() {
  durum.value = ''
  if (!navigator.mediaDevices?.getUserMedia) {
    durum.value = 'Bu tarayıcı kameraya erişemiyor. Galeriden fotoğraf seç veya barkodu yaz.'
    emit('hata', durum.value)
    return
  }
  try {
    akis = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    })
  } catch {
    durum.value = 'Kamera izni verilmedi. Ayarlardan kamera iznini aç.'
    emit('hata', durum.value)
    return
  }
  acik.value = true
  await nextTick()
  if (!video.value) return
  video.value.srcObject = akis
  await video.value.play()
  if (await dedektorKur()) {
    durum.value = 'Barkodu veya karekodu çerçeveye getir.'
    tarama = setInterval(tara, 280)
    return
  }
  durum.value = 'Canlı barkod okuma yok. Fotoğraf çekerek tanı.'
}

async function fotoIsle(kaynak, en, boy) {
  const kod = await kodBul(kaynak)
  if (kod) {
    navigator.vibrate?.(80)
    await isle(() => kodOku(kod), 'Kod okundu, ilaç aranıyor…')
    return
  }
  await isle(() => gorselTani(kucult(kaynak, en, boy)), 'Fotoğraf inceleniyor…')
}

function fotoCek() {
  const v = video.value
  if (!v?.videoWidth) {
    durum.value = 'Kamera henüz hazır değil.'
    return
  }
  fotoIsle(v, v.videoWidth, v.videoHeight)
}

function fotoSec(ev) {
  const dosya = ev.target.files?.[0]
  if (!dosya) return
  const resim = new Image()
  resim.onload = async () => {
    await fotoIsle(resim, resim.naturalWidth, resim.naturalHeight)
    URL.revokeObjectURL(resim.src)
  }
  resim.onerror = () => {
    durum.value = 'Fotoğraf okunamadı.'
    emit('hata', durum.value)
  }
  resim.src = URL.createObjectURL(dosya)
  ev.target.value = ''
}

function kapat() {
  durdur()
  emit('kapat')
}

onMounted(kameraAc)
</script>

<template>
  <Teleport to="body">
    <div class="fixed inset-0 z-50 flex flex-col bg-black text-white">
      <div class="guvenli-ust flex items-center justify-between px-4 py-3">
        <p class="font-medium">İlaç tara</p>
        <button type="button" class="rounded-full px-3 py-1 text-sm text-white/80" @click="kapat">Kapat</button>
      </div>
      <div class="relative min-h-0 flex-1 bg-black">
        <video ref="video" class="h-full w-full object-cover" playsinline muted autoplay />
        <div class="pointer-events-none absolute inset-8 rounded-2xl border-2 border-white/70" />
      </div>
      <div class="guvenli-alt space-y-2 bg-black/90 px-4 py-3">
        <p class="text-sm text-white/80">{{ durum || (acik ? 'Kamera açık' : 'Kamera açılıyor…') }}</p>
        <div class="grid grid-cols-2 gap-2">
          <Buton type="button" :disabled="!acik || mesgul" @click="fotoCek">Fotoğraf çek</Buton>
          <Buton type="button" tur="ikincil" @click="kapat">Durdur</Buton>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <Buton type="button" tur="ikincil" :disabled="mesgul" @click="galeriGirdi?.click()">Galeriden seç</Buton>
          <Buton type="button" tur="ikincil" :disabled="mesgul" @click="kameraGirdi?.click()">Kameradan çek</Buton>
        </div>
        <input ref="galeriGirdi" type="file" accept="image/*" class="hidden" @change="fotoSec" />
        <input ref="kameraGirdi" type="file" accept="image/*" capture="environment" class="hidden" @change="fotoSec" />
      </div>
    </div>
  </Teleport>
</template>
