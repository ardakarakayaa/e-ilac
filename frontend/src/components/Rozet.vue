<script setup>
// Durum etiketleri veritabanındaki değerlerle aynı tutulur (örn. AsiKaydi.Durum)
const props = defineProps({ durum: { type: String, required: true } })
const renk = {
  PLANLANDI: 'bg-blue-100 text-bilgi',
  YAKLASIYOR: 'bg-amber-100 text-uyari',
  GECTI: 'bg-gray-100 text-soluk',
  PLANLANMADI: 'bg-gray-100 text-soluk',
  UYGULANDI: 'bg-green-100 text-basari',
  YAPILDI: 'bg-green-100 text-basari',
  TAMAMLANDI: 'bg-green-100 text-basari',
  ALINDI: 'bg-green-100 text-basari',
  GEC_ALINDI: 'bg-amber-100 text-uyari',
  KACIRILDI: 'bg-red-100 text-hata',
  GECIKTI: 'bg-amber-100 text-uyari',
  BEKLIYOR: 'bg-blue-100 text-bilgi',
  ATLANDI: 'bg-gray-100 text-soluk',
  IPTAL: 'bg-red-100 text-hata',
}
const yazi = {
  PLANLANDI: 'Planlandı', YAKLASIYOR: 'Yaklaşıyor', GECTI: 'Geçti', PLANLANMADI: 'Planlanmadı', UYGULANDI: 'Uygulandı', YAPILDI: 'Yapıldı', TAMAMLANDI: 'Tamamlandı', ALINDI: 'Alındı', GEC_ALINDI: 'Geç alındı', KACIRILDI: 'Kaçırıldı', GECIKTI: 'Gecikti',
  BEKLIYOR: 'Bekliyor', ATLANDI: 'Atlandı', IPTAL: 'İptal',
}
</script>

<template>
  <span :class="renk[props.durum] ?? 'bg-gray-100 text-soluk'"
    class="rounded-full px-2.5 py-0.5 text-xs font-medium">
    {{ yazi[props.durum] ?? props.durum }}
  </span>
</template>
