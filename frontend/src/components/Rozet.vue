<script setup>
// Durum etiketleri veritabanındaki değerlerle aynı tutulur (örn. AsiKaydi.Durum)
const props = defineProps({ durum: { type: String, required: true } })
const renk = {
  PLANLANDI: 'bg-bilgi-acik text-bilgi',
  YAKLASIYOR: 'bg-uyari-acik text-uyari',
  GECTI: 'bg-zemin text-soluk',
  PLANLANMADI: 'bg-zemin text-soluk',
  UYGULANDI: 'bg-basari-acik text-basari',
  YAPILDI: 'bg-basari-acik text-basari',
  TAMAMLANDI: 'bg-basari-acik text-basari',
  ALINDI: 'bg-basari-acik text-basari',
  GEC_ALINDI: 'bg-uyari-acik text-uyari',
  KACIRILDI: 'bg-hata-acik text-hata',
  GECIKTI: 'bg-hata-acik text-hata',
  BEKLIYOR: 'bg-bilgi-acik text-bilgi',
  ATLANDI: 'bg-zemin text-soluk',
  IPTAL: 'bg-hata-acik text-hata',
  ONAYLANDI: 'bg-basari-acik text-basari',
  TESLIM_EDILDI: 'bg-basari-acik text-basari',
  SURESI_DOLDU: 'bg-zemin text-soluk',
  NORMAL: 'bg-basari-acik text-basari',
  DUSUK: 'bg-uyari-acik text-uyari',
  YUKSEK: 'bg-hata-acik text-hata',
  GECERLI: 'bg-basari-acik text-basari',
  YENILEME_YAKLASIYOR: 'bg-uyari-acik text-uyari',
  RAPOR_BITTI: 'bg-hata-acik text-hata',
  YETERLI: 'bg-basari-acik text-basari',
  KRITIK: 'bg-hata-acik text-hata',
  BITTI: 'bg-hata-acik text-hata',
  RAPOR_BITMEDEN_BITECEK: 'bg-uyari-acik text-uyari',
  PASIF: 'bg-zemin text-soluk',
  ORTA: 'bg-uyari-acik text-uyari',
}
const yazi = {
  PLANLANDI: 'Planlandı', YAKLASIYOR: 'Yaklaşıyor', GECTI: 'Geçti', PLANLANMADI: 'Planlanmadı', UYGULANDI: 'Uygulandı', YAPILDI: 'Yapıldı', TAMAMLANDI: 'Tamamlandı', ALINDI: 'Alındı', GEC_ALINDI: 'Geç alındı', KACIRILDI: 'Kaçırıldı', GECIKTI: 'Gecikti',
  BEKLIYOR: 'Bekliyor', ATLANDI: 'Atlandı', IPTAL: 'İptal',
  ONAYLANDI: 'Onaylandı', TESLIM_EDILDI: 'Teslim edildi', SURESI_DOLDU: 'Süresi doldu',
  NORMAL: 'Normal', DUSUK: 'Düşük', GECERLI: 'Geçerli', YENILEME_YAKLASIYOR: 'Yenileme yakın',
  RAPOR_BITTI: 'Rapor bitti', YETERLI: 'Yeterli', KRITIK: 'Kritik', BITTI: 'Bitti',
  RAPOR_BITMEDEN_BITECEK: 'Rapor bitmeden bitecek', PASIF: 'Pasif', ORTA: 'Orta', YUKSEK: 'Yüksek',
}
</script>

<template>
  <span :class="renk[props.durum] ?? 'bg-zemin text-soluk'"
    class="rounded-full px-2.5 py-0.5 text-xs font-medium">
    {{ yazi[props.durum] ?? props.durum }}
  </span>
</template>
