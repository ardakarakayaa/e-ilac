<script setup>
import { anlikBildirim, anlikKapat } from '../yardimci/anlik'
</script>

<template>
  <Teleport to="body">
    <Transition name="anlik">
      <button
        v-if="anlikBildirim"
        type="button"
        class="anlik-bildirim"
        :class="anlikBildirim.tur === 'hata' ? 'anlik-hata' : 'anlik-bilgi'"
        @click="anlikKapat"
      >
        {{ anlikBildirim.mesaj }}
      </button>
    </Transition>
  </Teleport>
</template>
