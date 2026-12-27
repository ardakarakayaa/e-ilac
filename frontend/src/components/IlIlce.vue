<script setup>
// İl ve ilçe seçimi: ilk harfte iller, il seçilince o ilin ilçeleri listelenir.
import { computed, nextTick, ref } from 'vue'
import OneriKutusu from './OneriKutusu.vue'
import iller from '../veri/iller.json'

defineProps({
  ilYer: { type: String, default: 'İl' }, ilceYer: { type: String, default: 'İlçe' }, girdi: { type: String, default: '' },
  ilBaslik: { type: String, default: '' }, ilceBaslik: { type: String, default: '' }, zorunlu: Boolean, stokIl: Boolean,
})
const il = defineModel('il', { type: String, default: '' })
const ilce = defineModel('ilce', { type: String, default: '' })
const ilceKutusu = ref(null)
const adlar = Object.keys(iller)
const ilceler = computed(() => iller[il.value.trim()] ?? [])
// İl değişince önceki ilin ilçesi kalmasın; listeden seçildiyse ilçeye geçilir.
async function ilSecildi(s) {
  await nextTick()
  if (ilce.value && !ilceler.value.includes(ilce.value)) ilce.value = ''
  if (s) ilceKutusu.value?.odaklan()
}
</script>

<template>
  <div class="grid grid-cols-2 gap-2">
    <div class="min-w-0">
      <p v-if="ilBaslik" class="mb-1 text-xs text-soluk">{{ ilBaslik }}</p>
      <OneriKutusu v-model="il" etiket="İl" :secenekler="adlar" :placeholder="ilYer" :class="girdi" :required="zorunlu" maxlength="40" :data-stok-il="stokIl ? '' : undefined" @sec="ilSecildi" />
    </div>
    <div class="min-w-0">
      <p v-if="ilceBaslik" class="mb-1 text-xs text-soluk">{{ ilceBaslik }}</p>
      <OneriKutusu ref="ilceKutusu" v-model="ilce" etiket="İlçe" :secenekler="ilceler" :placeholder="ilceYer" :class="girdi" :required="zorunlu" maxlength="60" />
    </div>
  </div>
</template>
