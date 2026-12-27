<script setup>
// 24 saat seçici. Cihaz AM/PM gösterse bile değer her zaman SS:DD kalır.
import { computed, watchEffect } from 'vue'

const props = defineProps({
  modelValue: { type: String, default: '' },
  etiket: { type: String, default: 'Saat' },
  gerekli: Boolean,
})
const emit = defineEmits(['update:modelValue'])

const SAATLER = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'))
const DAKIKALAR = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'))

const parca = computed(() => {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(props.modelValue || '')
  return m ? { saat: m[1], dakika: m[2] } : { saat: '09', dakika: '00' }
})

function yaz(saat, dakika) {
  emit('update:modelValue', `${saat}:${dakika}`)
}
watchEffect(() => {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(props.modelValue || '')) emit('update:modelValue', '09:00')
})

const kutu = 'min-h-11 w-full rounded-xl border border-cizgi bg-yuzey px-2 text-center text-base font-semibold tabular-nums text-metin'
</script>

<template>
  <div class="mt-0.5 flex items-center gap-1" role="group" :aria-label="etiket">
    <select :value="parca.saat" :required="gerekli" :aria-label="`${etiket} saat`" :class="kutu" @change="yaz($event.target.value, parca.dakika)">
      <option v-for="s in SAATLER" :key="s" :value="s">{{ s }}</option>
    </select>
    <span class="font-semibold text-metin" aria-hidden="true">:</span>
    <select :value="parca.dakika" :required="gerekli" :aria-label="`${etiket} dakika`" :class="kutu" @change="yaz(parca.saat, $event.target.value)">
      <option v-for="d in DAKIKALAR" :key="d" :value="d">{{ d }}</option>
    </select>
  </div>
</template>
