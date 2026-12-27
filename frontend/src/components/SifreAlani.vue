<script setup>
// Şifre kutusu: göz düğmesi yazıyı gösterir/gizler; imleç, seçim ve klavye olduğu yerde kalır.
import { nextTick, ref } from 'vue'
import Ikon from './Ikon.vue'

defineOptions({ inheritAttrs: false })
const deger = defineModel({ type: String, default: '' })
const girdi = ref(null)
const acik = ref(false)

async function degistir() {
  const g = girdi.value
  const { selectionStart: bas, selectionEnd: son, selectionDirection: yon, scrollLeft } = g
  const geriKoy = () => { g.setSelectionRange(bas, son, yon); g.scrollLeft = scrollLeft }
  acik.value = !acik.value
  await nextTick()
  geriKoy()
  // Bazı tarayıcılar kutunun türü değişince imleci bir sonraki çizimde sıfırlar.
  requestAnimationFrame(() => { if (g.selectionStart !== bas || g.selectionEnd !== son) geriKoy() })
}
</script>

<template>
  <div class="relative">
    <input ref="girdi" v-model="deger" v-bind="$attrs" :type="acik ? 'text' : 'password'" autocapitalize="off" autocorrect="off" spellcheck="false" class="sifre-girdi !pr-13" />
    <button type="button" class="absolute inset-y-0 right-1 my-auto flex h-11 w-11 items-center justify-center rounded-lg text-soluk active:bg-zemin" :aria-label="acik ? 'Şifreyi gizle' : 'Şifreyi göster'" :aria-pressed="acik"
      @pointerdown.prevent @mousedown.prevent @click="degistir"><Ikon :ad="acik ? 'gozKapali' : 'goz'" :boyut="21" /></button>
  </div>
</template>
