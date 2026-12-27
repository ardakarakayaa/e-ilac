<script setup>
// Bağımlılıksız basit ikon seti (24x24, çizgi stili)
defineProps({ ad: { type: String, required: true }, boyut: { type: Number, default: 24 } })
const yollar = {
  ev: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  takvim: 'M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z',
  grafik: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  kisi: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  hap: 'M10.5 20.5a5 5 0 0 1-7-7l10-10a5 5 0 0 1 7 7zM8.5 8.5l7 7',
  asi: 'M18 2l4 4M15 5l4 4M9 11l4 4M17 7 7 17l-3 1 1-3L15 5M2 22l3-3',
  doktor: 'M6 3v6a4 4 0 0 0 8 0V3M10 13v3a5 5 0 0 0 10 0v-2M20 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  goz: 'M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  gozKapali: 'M4 4l16 16M9.9 5.7A10 10 0 0 1 12 5.5C18.4 5.5 22 12 22 12a17 17 0 0 1-3 3.6M6.2 7.4A16.500 16.500 0 0 0 2 12s3.600 6.500 10 6.500a10 10 0 0 0 4.300-1M9.900 9.900a3 3 0 0 0 4.200 4.200',
  geri: 'M15 18l-6-6 6-6',
  arti: 'M12 5v14M5 12h14',
  kalp: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 5.6-7 10-7 10z',
  kilit: 'M8 11V8a4 4 0 0 1 8 0v3M7 11h10a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1z',
  ayar: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  barkod: 'M4 6v12M8 6v12M11 6v12M15 6v12M17.5 6v12M20 6v12',
  kamera: 'M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z',
  saat: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l2.5 2M10 2h4M12 2v3',
  zil: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4',
  damla: 'M12 3s6.5 6.6 6.5 11.2a6.5 6.5 0 0 1-13 0C5.5 9.6 12 3 12 3z',
  tansiyon: 'M4.5 18a9 9 0 1 1 15 0M12 14l4-5M12 15.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
  gunes: 'M12 4V2M12 22v-2M4.9 4.9 3.5 3.5M20.5 20.5l-1.4-1.4M4 12H2M22 12h-2M4.9 19.1 3.5 20.5M20.5 3.5l-1.4 1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  ay: 'M20 14.5A8.5 8.5 0 0 1 9.5 4 7 7 0 1 0 20 14.5z',
}
</script>

<template>
  <svg :width="boyut" :height="boyut" viewBox="0 0 24 24" fill="none" stroke="currentColor"
       stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path :d="yollar[ad]" />
  </svg>
</template>
