<script setup>
import DerinKutu from './DerinKutu.vue'
import Buton from './Buton.vue'

defineProps({
  analiz: { type: Object, required: true },
  pdfYukleniyor: Boolean,
})
defineEmits(['pdf'])

const durumSinif = {
  iyi: 'bg-white text-[#2f6b4f]',
  dikkat: 'bg-uyari-acik text-uyari',
  kritik: 'bg-hata-acik text-hata',
  notr: 'derin-ic text-white',
}
</script>

<template>
  <DerinKutu ikon="grafik" baslik="Kısa analiz" alt-baslik="Grafikteki sayılara göre üretilen yorum">
    <div v-if="analiz.durumlar?.length" class="mb-3 grid grid-cols-2 gap-2">
      <div v-for="d in analiz.durumlar" :key="d.etiket" class="rounded-xl px-3 py-2" :class="durumSinif[d.seviye] || durumSinif.notr">
        <p class="text-xs opacity-80">{{ d.etiket }}</p>
        <p class="text-sm font-semibold">{{ d.deger }}</p>
      </div>
    </div>
    <p class="text-sm leading-relaxed">{{ analiz.yorum }}</p>
    <ul v-if="analiz.destek?.length" class="mt-3 space-y-1 text-sm text-white/85">
      <li v-for="d in analiz.destek" :key="d">{{ d }}</li>
    </ul>
    <p class="mt-3 text-xs text-white/80">{{ analiz.uyari }}</p>
    <Buton class="mt-4" tur="beyaz" tam-genislik :disabled="pdfYukleniyor || analiz.raporHazir === false" @click="$emit('pdf')">
      {{ pdfYukleniyor ? 'Rapor hazırlanıyor…' : 'Durum raporu oluştur' }}
    </Buton>
    <p v-if="analiz.raporHazir === false" class="mt-2 text-center text-xs text-white/90">Rapor için yeterli kayıt yok. Bu durum bildirim olarak da gösterilir.</p>
  </DerinKutu>
</template>
