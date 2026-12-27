<script setup>
// İlaç eklerken: ilaç saati gelince hangi yakınlara haber gideceği (yakın listesindeki "bildirim alır" ayarı).
import { computed, onMounted, ref } from 'vue'
import Anahtar from './Anahtar.vue'
import { yakinGuncelle, yakinlar } from '../api/yakin'
import { bildir } from '../yardimci/anlik'

const props = defineProps({ hastaId: { type: [String, Number], required: true }, kendisi: Boolean })
const bilgi = ref(null)
const mesgul = ref(false)
const kisiler = computed(() => (bilgi.value?.matris ?? []).filter((k) => k.taraf === 'YAKIN'))
const degisebilir = computed(() => !!bilgi.value?.benimYetkilerim?.yakinYonetir)
async function yukle() {
  try { bilgi.value = await yakinlar(props.hastaId) } catch { bilgi.value = null }
}
onMounted(yukle)
async function degis(k, deger) {
  mesgul.value = true
  try {
    await yakinGuncelle(k.kullaniciId, { bildirimAlir: deger }, props.hastaId)
  } catch (e) { bildir(e.mesaj || 'Ayar değiştirilemedi.', 'hata') }
  await yukle()
  mesgul.value = false
}
</script>

<template>
  <div v-if="bilgi" class="space-y-1">
    <p class="text-sm font-medium">6. Yakınlara da haber verilsin mi?</p>
    <div v-for="k in kisiler" :key="k.kullaniciId" class="flex items-center justify-between gap-2">
      <span class="min-w-0 truncate text-sm">{{ k.adSoyad }}{{ k.benMiyim ? ' (ben)' : '' }}</span>
      <Anahtar acik-zemin :acik="k.bildirimAlir" :etiket="`${k.adSoyad} haber alsın`" :disabled="mesgul || !degisebilir" @degis="(v) => degis(k, v)" />
    </div>
    <p v-if="kisiler.length" class="text-xs text-soluk">Açık olanlara ilacın adı ve saati gider. Bu ayar hemen kaydedilir ve {{ kendisi ? 'bütün ilaçların' : 'bu kişinin bütün ilaçları' }} için geçerlidir.</p>
    <p v-else class="text-xs text-soluk">Henüz ekli yakın yok. Takip → Yakın bölümünden ekleyebilirsin.</p>
  </div>
</template>
