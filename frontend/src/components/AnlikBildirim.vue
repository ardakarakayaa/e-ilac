<script setup>
import { anlikBildirim, anlikKapat } from '../yardimci/anlik'

async function tikla() {
  const eylem = anlikBildirim.value?.eylem
  anlikKapat()
  if (typeof eylem === 'function') await eylem()
}
</script>

<template>
  <Teleport to="body">
    <Transition name="anlik">
      <div
        v-if="anlikBildirim"
        class="anlik-bildirim"
        :class="anlikBildirim.tur === 'hata' ? 'anlik-hata' : 'anlik-bilgi'"
        role="status"
      >
        <button type="button" class="min-w-0 flex-1 text-left" @click="anlikKapat">{{ anlikBildirim.mesaj }}</button>
        <button
          v-if="anlikBildirim.eylemYazi"
          type="button"
          class="anlik-eylem"
          @click="tikla"
        >
          {{ anlikBildirim.eylemYazi }}
        </button>
      </div>
    </Transition>
  </Teleport>
</template>
