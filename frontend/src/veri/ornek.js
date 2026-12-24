// ÖRNEK VERİ — sunucuya ulaşılamadığında ya da giriş yapılmadığında gösterilir.
// Alan adları gateway yanıtlarıyla aynıdır:
//   randevular -> GET /api/randevular        (dbo.vw_Randevular)
//   dozlar     -> GET /api/doz/hasta/{id}/bugun ve /gecmis (gRPC DozServisi)
//   asilar     -> GET /api/asi/hasta/{id}    (AsiServisi, donemler[].asilar[])

const gun = (fark) => {
  const d = new Date()
  d.setDate(d.getDate() + fark)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const randevular = [
  { randevuId: null, randevuAnahtari: 'KONTROL-1', tur: 'KONTROL', receteNo: 'RX-2026-001', hastaAdSoyad: 'Ayşe Demir', doktorAdSoyad: 'Dr. Can Öztürk', brans: 'Kardiyoloji', kurum: 'Şehir Hastanesi', tarih: gun(4), saat: null, durum: 'YAKLASIYOR', notlar: 'Raporlu ilaç kontrolü', iptalEdilebilir: false },
  { randevuId: 2, randevuAnahtari: 'RANDEVU-2', tur: 'RANDEVU', hastaAdSoyad: 'Ayşe Demir', doktorAdSoyad: 'Dr. Ayşe Yılmaz', brans: 'Çocuk Sağlığı', kurum: 'Merkez Aile Sağlığı', tarih: gun(2), saat: '10:30', durum: 'YAKLASIYOR', kaynak: 'MHRS', iptalEdilebilir: true },
  { randevuId: 3, randevuAnahtari: 'RANDEVU-3', tur: 'RANDEVU', hastaAdSoyad: 'Ayşe Demir', doktorAdSoyad: 'Dr. Zeynep Arslan', brans: 'Göz Hastalıkları', kurum: 'Şehir Hastanesi', tarih: gun(2), saat: '15:45', durum: 'YAKLASIYOR', kaynak: 'MHRS', iptalEdilebilir: true },
  { randevuId: 4, randevuAnahtari: 'RANDEVU-4', tur: 'RANDEVU', hastaAdSoyad: 'Ayşe Demir', doktorAdSoyad: 'Dr. Mehmet Kaya', brans: 'Dahiliye', kurum: 'Şehir Hastanesi', tarih: gun(-11), saat: '09:00', durum: 'TAMAMLANDI', kaynak: 'MHRS', iptalEdilebilir: false },
  { randevuId: 5, randevuAnahtari: 'RANDEVU-5', tur: 'RANDEVU', hastaAdSoyad: 'Ayşe Demir', doktorAdSoyad: 'Dr. Ali Şen', brans: 'Ortopedi', kurum: 'Devlet Hastanesi', tarih: gun(18), saat: '13:15', durum: 'PLANLANDI', kaynak: 'MHRS', iptalEdilebilir: true },
]

// Bugünün dozları
export const dozlar = [
  { dozId: 101, ilacAd: 'Parol 500 mg', dozMiktari: 1, aclikTokluk: 'TOK', planlananZaman: `${gun(0)}T09:00`, durum: 'ALINDI' },
  { dozId: 102, ilacAd: 'Augmentin 1000 mg', dozMiktari: 1, aclikTokluk: 'TOK', planlananZaman: `${gun(0)}T13:00`, durum: 'GEC_ALINDI' },
  { dozId: 103, ilacAd: 'Parol 500 mg', dozMiktari: 1, aclikTokluk: 'TOK', planlananZaman: `${gun(0)}T17:00`, durum: 'KACIRILDI' },
  { dozId: 104, ilacAd: 'Augmentin 1000 mg', dozMiktari: 1, aclikTokluk: 'TOK', planlananZaman: `${gun(0)}T21:00`, durum: 'BEKLIYOR' },
]

// Son 14 günün doz geçmişi (rapor grafiği için, sabit desenle üretilir)
export const dozGecmisi = Array.from({ length: 14 }, (_, i) => {
  const g = gun(i - 13)
  const desen = ['ALINDI', 'ALINDI', 'GEC_ALINDI', 'ALINDI']
  if (i % 4 === 1) desen[2] = 'KACIRILDI'
  if (i % 5 === 3) desen[3] = 'GEC_ALINDI'
  if (i === 9) desen[1] = 'KACIRILDI'
  return desen.map((durum, j) => ({
    dozId: 1000 + i * 4 + j, ilacAd: j % 2 ? 'Augmentin 1000 mg' : 'Parol 500 mg',
    planlananZaman: `${g}T${['09', '13', '17', '21'][j]}:00`, durum,
  }))
}).flat()

// Çocuk aşı takvimi (takipDurumu: YAPILDI, GECIKTI, YAKLASIYOR, PLANLANDI)
export const asilar = [
  { asiKaydiId: 1, asiAd: 'Hepatit B', dozEtiketi: '1. doz', planlananTarih: gun(-200), uygulananTarih: gun(-200), takipDurumu: 'YAPILDI' },
  { asiKaydiId: 2, asiAd: 'Hepatit B', dozEtiketi: '2. doz', planlananTarih: gun(-170), uygulananTarih: gun(-168), takipDurumu: 'YAPILDI' },
  { asiKaydiId: 3, asiAd: 'BCG (Verem)', dozEtiketi: '1. doz', planlananTarih: gun(-140), uygulananTarih: gun(-139), takipDurumu: 'YAPILDI' },
  { asiKaydiId: 4, asiAd: "5'li Karma", dozEtiketi: '1. doz', planlananTarih: gun(-140), uygulananTarih: gun(-140), takipDurumu: 'YAPILDI' },
  { asiKaydiId: 5, asiAd: 'Konjuge Pnömokok', dozEtiketi: '3. doz', planlananTarih: gun(-9), takipDurumu: 'GECIKTI' },
  { asiKaydiId: 6, asiAd: 'Hepatit B', dozEtiketi: '3. doz', planlananTarih: gun(5), takipDurumu: 'YAKLASIYOR' },
  { asiKaydiId: 7, asiAd: 'Suçiçeği', dozEtiketi: '1. doz', planlananTarih: gun(30), takipDurumu: 'PLANLANDI' },
  { asiKaydiId: 8, asiAd: 'Kızamık-Kızamıkçık-Kabakulak', dozEtiketi: '1. doz', planlananTarih: gun(160), takipDurumu: 'PLANLANDI' },
]

export const tarihYaz = (t, saatli = false) =>
  new Date(t).toLocaleString('tr-TR', saatli
    ? { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }
    : { day: 'numeric', month: 'long', year: 'numeric' })
