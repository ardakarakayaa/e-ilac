<script setup>
// MHRS'de alınan randevuyu uygulamaya kaydetme formu (POST /api/randevular)
import { ref } from 'vue'
import Buton from './Buton.vue'
import SaatAlani from './SaatAlani.vue'
import { randevuKaydet } from '../api/randevu'
import { hastaIdBul } from '../api/istemci'

const props = defineProps({ varsayilanTarih: String, varsayilanBrans: { type: String, default: '' } })
const emit = defineEmits(['kaydedildi', 'kapat'])

const form = ref({ tarih: props.varsayilanTarih ?? '', saat: '', hastane: '', brans: props.varsayilanBrans, doktorAdSoyad: '', notlar: '' })
const hata = ref('')
const kaydediliyor = ref(false)

async function kaydet() {
  hata.value = ''
  kaydediliyor.value = true
  try {
    const hastaId = await hastaIdBul()
    const govde = { hastaId: Number(hastaId), ...form.value }
    for (const k of ['doktorAdSoyad', 'notlar']) if (!govde[k]) delete govde[k]
    emit('kaydedildi', await randevuKaydet(govde))
  } catch (e) {
    hata.value = e.durum === 409 ? 'Bu saatte zaten bir randevu var.'
      : e.durum === 400 ? 'Bilgileri kontrol et (tarih bugünden önce olamaz).'
      : e.durum === 401 || !e.durum ? 'Kaydetmek için Profil sekmesinden giriş yap.'
      : 'Randevu kaydedilemedi.'
  } finally {
    kaydediliyor.value = false
  }
}

const alan = 'w-full rounded-xl border border-cizgi bg-yuzey px-3 py-2.5 outline-none focus:border-ana'
</script>

<template>
  <form class="space-y-3" @submit.prevent="kaydet">
    <p class="text-sm text-soluk">MHRS'den aldığın randevunun bilgilerini gir, takviminde görünsün.</p>
    <div class="grid grid-cols-2 gap-3">
      <label class="text-xs text-soluk">Tarih<input v-model="form.tarih" type="date" required :class="alan" /></label>
      <label class="text-xs text-soluk">Saat<SaatAlani v-model="form.saat" etiket="Randevu saati" gerekli /></label>
    </div>
    <input v-model="form.hastane" required maxlength="120" placeholder="Hastane" :class="alan" />
    <input v-model="form.brans" required maxlength="80" placeholder="Branş (örn. Dahiliye)" :class="alan" />
    <input v-model="form.doktorAdSoyad" maxlength="130" placeholder="Doktor adı (isteğe bağlı)" :class="alan" />
    <textarea v-model="form.notlar" maxlength="500" rows="2" placeholder="Not (isteğe bağlı)" :class="alan" />
    <p v-if="hata" class="text-sm text-hata">{{ hata }}</p>
    <div class="flex gap-2">
      <Buton tur="hayalet" class="flex-1" @click="emit('kapat')">Vazgeç</Buton>
      <Buton type="submit" class="flex-1" :disabled="kaydediliyor">{{ kaydediliyor ? 'Kaydediliyor…' : 'Kaydet' }}</Buton>
    </div>
  </form>
</template>
