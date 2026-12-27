<script setup>
import { ref } from 'vue'
import Buton from './Buton.vue'
import { dozAlindi } from '../api/doz'
import { bildir } from '../yardimci/anlik'
import { bekleyenDoz, dozHatirlatKapat } from '../yardimci/dozHatirlatma'

const mesgul = ref(false)

async function aldim() {
  const d = bekleyenDoz.value
  if (!d || mesgul.value) return
  mesgul.value = true
  try {
    const c = await dozAlindi(d.dozId)
    bildir(c.mesaj || `${d.ilacAd} alındı olarak işaretlendi.`)
    dozHatirlatKapat()
  } catch (e) {
    bildir(e.mesaj || 'Doz işaretlenemedi.', 'hata')
  } finally {
    mesgul.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div v-if="bekleyenDoz" class="doz-aldim-katman" role="dialog" aria-labelledby="doz-aldim-baslik">
      <div class="doz-aldim-kutu">
        <p class="text-xs font-semibold uppercase tracking-wide text-ana">İlaç saati geldi</p>
        <h2 id="doz-aldim-baslik" class="mt-1 text-lg font-semibold">{{ bekleyenDoz.ilacAd }}</h2>
        <p class="mt-1 text-sm text-soluk">
          <template v-if="bekleyenDoz.kisi">{{ bekleyenDoz.kisi }} · </template>
          {{ bekleyenDoz.zaman ? bekleyenDoz.zaman.slice(11, 16) : 'Şimdi' }}
        </p>
        <Buton class="mt-4 min-h-12" tam-genislik :disabled="mesgul" @click="aldim">{{ mesgul ? 'İşaretleniyor…' : 'Aldım' }}</Buton>
        <button type="button" class="mt-2 min-h-11 w-full text-sm font-medium text-soluk" @click="dozHatirlatKapat">Şimdi değil</button>
      </div>
    </div>
  </Teleport>
</template>
