<script setup>
// Yazdıkça baştan eşleşen seçenekleri gösteren kutu. Elle yazılan ve listede olan ad, düzgün yazımına çevrilir.
import { computed, nextTick, ref, useId } from 'vue'

defineOptions({ inheritAttrs: false })
const props = defineProps({ secenekler: { type: Array, default: () => [] }, etiket: { type: String, required: true } })
const emit = defineEmits(['sec'])
const deger = defineModel({ type: String, default: '' })

const id = useId()
const girdi = ref(null)
const acik = ref(false)
const yazdi = ref(false) // kutuya yeni girildiyse bütün liste, yazınca eşleşenler
const sira = ref(-1)
const kucuk = (m) => m.trim().toLocaleLowerCase('tr-TR')
const sade = (m) => kucuk(m).replace(/ı/g, 'i').replace(/â/g, 'a').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const bulunan = computed(() => {
  if (!yazdi.value || !deger.value.trim()) return props.secenekler
  const tam = props.secenekler.filter((s) => kucuk(s).startsWith(kucuk(deger.value)))
  const benzer = props.secenekler.filter((s) => !tam.includes(s) && sade(s).startsWith(sade(deger.value)))
  return [...tam, ...benzer]
})
const gorunur = computed(() => acik.value && bulunan.value.length > 0)

function gorunurYap() { nextTick(() => document.getElementById(id)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })) }
function ac() { acik.value = true; yazdi.value = false; sira.value = -1; gorunurYap() }
function yaz() { acik.value = true; yazdi.value = true; sira.value = -1; gorunurYap() }
function sec(s) {
  deger.value = s
  acik.value = false
  emit('sec', s)
}
function ayril() {
  acik.value = false
  const es = props.secenekler.find((s) => sade(s) === sade(deger.value))
  if (es && es !== deger.value) deger.value = es
  if (yazdi.value) emit('sec', '')
  yazdi.value = false
}
function tus(e) {
  if (e.key === 'Escape') acik.value = false
  if (['ArrowDown', 'ArrowUp'].includes(e.key) && bulunan.value.length) {
    e.preventDefault()
    acik.value = true
    const n = bulunan.value.length
    sira.value = (sira.value + (e.key === 'ArrowDown' ? 1 : sira.value < 0 ? 0 : -1) + n) % n
    nextTick(() => document.getElementById(`${id}-${sira.value}`)?.scrollIntoView({ block: 'nearest' }))
  }
  if (e.key === 'Enter' && gorunur.value && (sira.value >= 0 || (yazdi.value && deger.value.trim()))) {
    e.preventDefault()
    sec(bulunan.value[Math.max(0, sira.value)])
  }
}
defineExpose({ odaklan: () => girdi.value?.focus() })
</script>

<template>
  <div class="relative min-w-0">
    <input ref="girdi" v-model="deger" v-bind="$attrs" autocomplete="off" role="combobox" aria-autocomplete="list" :aria-label="etiket" :aria-expanded="gorunur" :aria-controls="id"
      :aria-activedescendant="gorunur && sira >= 0 ? `${id}-${sira}` : undefined" @focus="ac" @click="acik || ac()" @input="yaz" @keydown="tus" @blur="ayril" />
    <ul v-if="gorunur" :id="id" role="listbox" :aria-label="etiket" class="absolute inset-x-0 top-full scroll-mb-24 z-[9] mt-1 max-h-44 overflow-y-auto overscroll-contain rounded-xl border border-cizgi bg-yuzey py-1 text-left text-sm text-metin shadow-xl" @mousedown.prevent>
      <li v-for="(s, i) in bulunan" :id="`${id}-${i}`" :key="s" role="option" :aria-selected="s === deger" class="flex min-h-11 cursor-pointer items-center px-3 active:bg-ana-acik"
        :class="i === sira ? 'bg-ana-acik' : s === deger ? 'font-semibold text-ana' : 'hover:bg-zemin'" @click="sec(s)">{{ s }}</li>
    </ul>
  </div>
</template>
