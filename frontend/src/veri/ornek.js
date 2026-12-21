// ÖRNEK VERİ — backend uçları hazır olana kadar ekranları doldurmak için.
// Alan adları veritabanı tablolarıyla aynı tutuldu (DozPlani, AsiKaydi/AsiTanim).

// GET /api/randevular yanıtına benzer şekilde: kontrol randevusu (reçeteden) + MHRS randevusu (saatli).
export const randevular = [
  { receteId: 1, tarih: '2026-12-28', kalanGun: 7, durum: 'YAKLASIYOR', hastaAdSoyad: 'Ayşe Demir', doktorAdSoyad: 'Dr. Can Öztürk', brans: 'Kardiyoloji', kurum: 'Şehir Hastanesi', receteNo: 'RX-2026-001', not: 'Raporlu ilaç kontrolü' },
  { randevuId: 2, tarih: '2026-12-23', saat: '10:30', durum: 'PLANLANDI', hastaAdSoyad: 'Ayşe Demir', doktorAdSoyad: 'Dr. Ayşe Yılmaz', brans: 'Çocuk Sağlığı', kurum: 'Merkez Aile Sağlığı' },
  { randevuId: 3, tarih: '2026-12-23', saat: '15:45', durum: 'PLANLANDI', hastaAdSoyad: 'Ayşe Demir', doktorAdSoyad: 'Dr. Zeynep Arslan', brans: 'Göz Hastalıkları', kurum: 'Şehir Hastanesi' },
  { randevuId: 4, tarih: '2026-12-10', saat: '09:00', durum: 'GECTI', hastaAdSoyad: 'Ayşe Demir', doktorAdSoyad: 'Dr. Mehmet Kaya', brans: 'Dahiliye', kurum: 'Şehir Hastanesi' },
]

export const dozlar = [
  { DozId: 101, IlacAd: 'Parol 500 mg', PlanlananZaman: '2026-12-21T09:00', Durum: 'ALINDI' },
  { DozId: 102, IlacAd: 'Augmentin 1000 mg', PlanlananZaman: '2026-12-21T13:00', Durum: 'GEC_ALINDI' },
  { DozId: 103, IlacAd: 'Parol 500 mg', PlanlananZaman: '2026-12-21T17:00', Durum: 'KACIRILDI' },
  { DozId: 104, IlacAd: 'Augmentin 1000 mg', PlanlananZaman: '2026-12-21T21:00', Durum: 'BEKLIYOR' },
  { DozId: 105, IlacAd: 'Parol 500 mg', PlanlananZaman: '2026-12-22T09:00', Durum: 'BEKLIYOR' },
]

export const asilar = [
  { AsiKaydiId: 1, Ad: 'Hepatit B', DozSirasi: 1, PlanlananTarih: '2026-06-01', Durum: 'UYGULANDI' },
  { AsiKaydiId: 2, Ad: 'Hepatit B', DozSirasi: 2, PlanlananTarih: '2026-07-01', Durum: 'UYGULANDI' },
  { AsiKaydiId: 3, Ad: 'BCG (Verem)', DozSirasi: 1, PlanlananTarih: '2026-08-01', Durum: 'GECIKTI' },
  { AsiKaydiId: 4, Ad: "5'li Karma", DozSirasi: 1, PlanlananTarih: '2026-08-01', Durum: 'UYGULANDI' },
  { AsiKaydiId: 5, Ad: 'Hepatit B', DozSirasi: 3, PlanlananTarih: '2026-12-01', Durum: 'PLANLANDI' },
  { AsiKaydiId: 7, Ad: 'Konjuge Pnömokok', DozSirasi: 3, PlanlananTarih: '2026-12-15', Durum: 'GECIKTI' },
  { AsiKaydiId: 8, Ad: 'Suçiçeği', DozSirasi: 1, PlanlananTarih: '2026-12-29', Durum: 'PLANLANDI' },
  { AsiKaydiId: 6, Ad: 'Kızamık-Kızamıkçık-Kabakulak', DozSirasi: 1, PlanlananTarih: '2027-06-01', Durum: 'PLANLANDI' },
]

export const tarihYaz = (t, saatli = false) =>
  new Date(t).toLocaleString('tr-TR', saatli
    ? { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }
    : { day: 'numeric', month: 'long', year: 'numeric' })
