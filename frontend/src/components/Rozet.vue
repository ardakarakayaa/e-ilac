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
  NORMAL: 'bg-green-100 text-basari',
  DUSUK: 'bg-amber-100 text-uyari',
  YUKSEK: 'bg-red-100 text-hata',
  GECERLI: 'bg-green-100 text-basari',
  YENILEME_YAKLASIYOR: 'bg-amber-100 text-uyari',
  RAPOR_BITTI: 'bg-red-100 text-hata',
  YETERLI: 'bg-green-100 text-basari',
  KRITIK: 'bg-red-100 text-hata',
  BITTI: 'bg-red-100 text-hata',
  RAPOR_BITMEDEN_BITECEK: 'bg-amber-100 text-uyari',
  PASIF: 'bg-gray-100 text-soluk',
  ORTA: 'bg-amber-100 text-uyari',
  ONAYLANDI: 'bg-green-100 text-basari',
  TESLIM_EDILDI: 'bg-green-100 text-basari',
  SURESI_DOLDU: 'bg-gray-100 text-soluk',
}
const yazi = {
  PLANLANDI: 'Planlandı', YAKLASIYOR: 'Yaklaşıyor', GECTI: 'Geçti', PLANLANMADI: 'Planlanmadı', UYGULANDI: 'Uygulandı', YAPILDI: 'Yapıldı', TAMAMLANDI: 'Tamamlandı', ALINDI: 'Alındı', GEC_ALINDI: 'Geç alındı', KACIRILDI: 'Kaçırıldı', GECIKTI: 'Gecikti',
  BEKLIYOR: 'Bekliyor', ATLANDI: 'Atlandı', IPTAL: 'İptal',
  NORMAL: 'Normal', DUSUK: 'Düşük', GECERLI: 'Geçerli', YENILEME_YAKLASIYOR: 'Yenileme yakın',
  RAPOR_BITTI: 'Rapor bitti', YETERLI: 'Yeterli', KRITIK: 'Kritik', BITTI: 'Bitti',
  RAPOR_BITMEDEN_BITECEK: 'Rapor bitmeden bitecek', PASIF: 'Pasif', ORTA: 'Orta', YUKSEK: 'Yüksek',
  ONAYLANDI: 'Onaylandı', TESLIM_EDILDI: 'Teslim edildi', SURESI_DOLDU: 'Süresi doldu',
}
</script>

<template>
  <span :class="renk[props.durum] ?? 'bg-gray-100 text-soluk'"
    class="rounded-full px-2.5 py-0.5 text-xs font-medium">
    {{ yazi[props.durum] ?? props.durum }}
  </span>
</template>
