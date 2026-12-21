// Bellek içi sahte depo: src/veri/depo.js ile aynı arayüz. Yalnız testlerde kullanılır.
// database/08_ornek_veri.sql'in küçük bir kopyasını ve SQL yordamlarının temel kurallarını modeller:
//   sp_DozAlimKaydet (tolerans, GEC_ALINDI, zincirleme kaydırma), sp_DozErtele, fn_OnayYetkisiVarMi, fn_HastaErisimVarMi.
// SQL hataları, mssql sürücüsündeki gibi `number` alanı taşıyan Error olarak fırlatılır.

function sqlHatasi(numara, mesaj) {
  return Object.assign(new Error(mesaj), { number: numara })
}

// "YYYY-MM-DDTHH:mm:ss" (ofsetsiz) <-> dakika hesabı
const ms = (t) => Date.parse(`${t}Z`)
const metin = (n) => new Date(n).toISOString().slice(0, 19)
export const dkEkle = (t, dk) => metin(ms(t) + dk * 60000)
const dkFark = (a, b) => Math.round((ms(b) - ms(a)) / 60000)

export function sahteDepoOlustur({ simdi = '2026-12-01T12:00:00', bugun = '2026-12-01' } = {}) {
  const saat = { simdi }
  const kullanicilar = { 1: 'ADMIN', 2: 'HASTA', 3: 'YAKIN', 4: 'DOKTOR', 5: 'HASTA' }
  const hastalar = {
    1: { kullaniciId: 2, onayModu: 'ORTAK' }, // Ayşe
    3: { kullaniciId: null, onayModu: 'YAKIN' }, // Deniz (çocuk)
  }
  const yakinlar = [
    { hastaId: 1, kullaniciId: 3, onay: true },
    { hastaId: 3, kullaniciId: 5, onay: true },
  ]
  const doktorHastalari = { 4: [1, 3] }

  // Ayşe - Glifor: 08:00 ve 20:00, aralık 480 dk; Deniz - Largopen 08/14/20, aralık 360 dk
  const dozlar = []
  let siradaki = 1
  const gunler = ['2026-11-30', bugun, '2026-12-02']
  for (const gun of gunler) {
    for (const s of ['08:00', '20:00']) {
      const t = `${gun}T${s}:00`
      dozlar.push({ dozId: siradaki++, kalemId: 1, hastaId: 1, ilacAd: 'Glifor 1000 mg', dozMiktari: 1, aclikTokluk: 'TOK', aralikDk: 480, orijinal: t, planlanan: t })
    }
    for (const s of ['08:00', '14:00', '20:00']) {
      const t = `${gun}T${s}:00`
      dozlar.push({ dozId: siradaki++, kalemId: 3, hastaId: 3, ilacAd: 'Largopen 250 mg/5 ml', dozMiktari: 5, aclikTokluk: '', aralikDk: 360, orijinal: t, planlanan: t })
    }
  }
  for (const d of dozlar) {
    Object.assign(d, { gerceklesen: '', durum: d.orijinal < `${bugun}T00:00:00` ? 'ALINDI' : 'BEKLIYOR', kaydirma: 0, uyari: 0, manuel: 0 })
    if (d.durum === 'ALINDI') d.gerceklesen = d.orijinal
  }

  const cagrilar = []

  function onayYetkisi(d, kullaniciId) {
    const h = hastalar[d.hastaId]
    const kendisi = h.kullaniciId === kullaniciId
    const yakin = yakinlar.some((y) => y.hastaId === d.hastaId && y.kullaniciId === kullaniciId && y.onay)
    switch (h.onayModu) {
      case 'HASTA':
        return kendisi
      case 'YAKIN':
        return yakin
      case 'ORTAK':
        return kendisi || yakin
      default:
        return kendisi || (yakin && dkFark(d.planlanan, saat.simdi) > 30)
    }
  }

  const disari = (d) => ({
    dozId: String(d.dozId),
    ilacAd: d.ilacAd,
    dozMiktari: d.dozMiktari,
    aclikTokluk: d.aclikTokluk,
    orijinalZaman: d.orijinal,
    planlananZaman: d.planlanan,
    gerceklesenZaman: d.gerceklesen,
    durum: d.durum,
    kaydirmaDakika: d.kaydirma,
    uyariSayisi: d.uyari,
    gecikmeDakika: d.durum === 'BEKLIYOR' && d.planlanan < saat.simdi ? dkFark(d.planlanan, saat.simdi) : 0,
  })

  return {
    saat,
    dozlar,
    cagrilar,
    async saglik() {
      return { veritabani: 'hazir' }
    },
    async dozAlindi({ dozId, kullaniciId, zaman, toleransDakika }) {
      cagrilar.push({ islem: 'dozAlindi', dozId, kullaniciId, zaman, toleransDakika })
      const alim = zaman ?? saat.simdi
      if (alim > dkEkle(saat.simdi, 5)) throw sqlHatasi(50056, 'Alım zamanı gelecekte olamaz.')
      const d = dozlar.find((x) => x.dozId === dozId)
      if (!d) throw sqlHatasi(50020, 'Doz bulunamadı.')
      if (!onayYetkisi(d, kullaniciId)) throw sqlHatasi(50021, 'Bu kullanıcının dozu onaylama yetkisi yok.')
      if (!['BEKLIYOR', 'KACIRILDI'].includes(d.durum)) throw sqlHatasi(50022, 'Doz zaten işlenmiş.')
      if (alim < dkEkle(d.planlanan, -120)) throw sqlHatasi(50023, 'Doz planlanan saatten çok erken işaretlenemez.')
      const gecikme = dkFark(d.planlanan, alim)
      d.durum = gecikme > toleransDakika ? 'GEC_ALINDI' : 'ALINDI'
      d.gerceklesen = alim
      let kaydirilan = 0
      if (d.durum === 'GEC_ALINDI') {
        let onceki = alim
        let sonOrijinal = d.orijinal
        for (;;) {
          const s = dozlar
            .filter((x) => x.kalemId === d.kalemId && x.durum === 'BEKLIYOR' && x.orijinal > sonOrijinal)
            .sort((a, b) => (a.orijinal < b.orijinal ? -1 : 1))[0]
          if (!s) break
          const yeni = dkEkle(onceki, d.aralikDk)
          if (s.planlanan >= yeni) break
          s.kaydirma += dkFark(s.planlanan, yeni)
          s.planlanan = yeni
          kaydirilan++
          onceki = yeni
          sonOrijinal = s.orijinal
        }
      }
      const mesaj =
        d.durum === 'GEC_ALINDI'
          ? `${d.ilacAd} ${gecikme} dk geç alındı. ${kaydirilan} sonraki doz güvenli aralığa (${d.aralikDk} dk) göre kaydırıldı.`
          : `${d.ilacAd} zamanında alındı.`
      return { durum: d.durum, kaydirilan, mesaj }
    },
    async dozErtele({ dozId, kullaniciId, dakika }) {
      cagrilar.push({ islem: 'dozErtele', dozId, kullaniciId, dakika })
      if (dakika < 5 || dakika > 120) throw sqlHatasi(50051, 'Erteleme süresi 5-120 dakika arasında olmalıdır.')
      const d = dozlar.find((x) => x.dozId === dozId)
      if (!d) throw sqlHatasi(50020, 'Doz bulunamadı.')
      if (!onayYetkisi(d, kullaniciId)) throw sqlHatasi(50021, 'Bu kullanıcının dozu erteleme yetkisi yok.')
      if (d.durum !== 'BEKLIYOR') throw sqlHatasi(50022, 'Doz zaten işlenmiş.')
      if (d.planlanan > dkEkle(saat.simdi, 60)) throw sqlHatasi(50052, 'Doz saatine 60 dakikadan fazla varken ertelenemez.')
      const yeni = dkEkle(d.planlanan > saat.simdi ? d.planlanan : saat.simdi, dakika)
      const fark = dkFark(d.planlanan, yeni)
      if (d.manuel + fark > 120) throw sqlHatasi(50053, 'Bu doz toplamda en fazla 120 dakika ertelenebilir.')
      const sonraki = dozlar
        .filter((x) => x.kalemId === d.kalemId && x.durum === 'BEKLIYOR' && x.orijinal > d.orijinal)
        .sort((a, b) => (a.orijinal < b.orijinal ? -1 : 1))[0]
      if (sonraki && yeni >= sonraki.planlanan) throw sqlHatasi(50054, 'Doz bir sonraki dozun saatine kadar ertelenemez.')
      d.manuel += fark
      d.kaydirma += fark
      d.planlanan = yeni
      return { yeniZaman: yeni, mesaj: `${d.ilacAd} dozu ${yeni.slice(11, 16)} saatine ertelendi.` }
    },
    async hastaErisimi(hastaId, kullaniciId) {
      const rol = kullanicilar[kullaniciId]
      const h = hastalar[hastaId]
      const erisim =
        rol === 'ADMIN' ||
        (h && h.kullaniciId === kullaniciId) ||
        yakinlar.some((y) => y.hastaId === hastaId && y.kullaniciId === kullaniciId) ||
        (doktorHastalari[kullaniciId] ?? []).includes(hastaId)
      return { erisim: Boolean(rol && erisim), hastaVar: Boolean(h) }
    },
    async bugunkuDozlar(hastaId) {
      return dozlar
        .filter((d) => d.hastaId === hastaId && d.planlanan.startsWith(bugun) && d.durum !== 'IPTAL')
        .sort((a, b) => (a.planlanan < b.planlanan ? -1 : 1))
        .map(disari)
    },
    async dozGecmisi(hastaId, gun) {
      cagrilar.push({ islem: 'dozGecmisi', hastaId, gun })
      return dozlar
        .filter((d) => d.hastaId === hastaId && d.orijinal <= `${bugun}T23:59:59`)
        .sort((a, b) => (a.orijinal < b.orijinal ? 1 : -1))
        .map(disari)
    },
    async uyariTuru(ayarlar) {
      cagrilar.push({ islem: 'uyariTuru', ayarlar })
      return { hatirlatma: 2, uyari: 1, kacirilan: 1 }
    },
  }
}
