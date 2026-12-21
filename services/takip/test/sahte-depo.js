// Bellek içi sahte depo: src/veri/depo.js ile aynı arayüz. Yalnız testlerde kullanılır.
// fn_RaporluIlacTakip, fn_ReceteYetkiSeviyesi, sp_ReceteKontrolGuncelle ve sp_RaporUzat'ın temel kurallarını modeller.
// SQL hataları mssql sürücüsündeki gibi `number` alanı taşır.

const sqlHatasi = (numara, mesaj) => Object.assign(new Error(mesaj), { number: numara })
const gunFark = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000)
const gunEkle = (t, n) => new Date(Date.parse(t) + n * 86400000).toISOString().slice(0, 10)

export function sahteDepoOlustur({ bugun = '2026-12-01' } = {}) {
  const roller = { 1: 'ADMIN', 2: 'HASTA', 3: 'YAKIN', 4: 'DOKTOR', 5: 'HASTA' }
  const hastalar = { 1: { kullaniciId: 2, ad: 'Ayşe Yılmaz' }, 3: { kullaniciId: null, ad: 'Deniz Demir' } }
  const yakinlar = [
    { hastaId: 1, kullaniciId: 3, onay: true },
    { hastaId: 3, kullaniciId: 5, onay: true },
  ]
  const doktorlar = { 1: { kullaniciId: 4, adSoyad: 'Can Öztürk', brans: 'İç Hastalıkları', kurum: 'Kadıköy Devlet Hastanesi' } }
  const receteler = {
    1: { hastaId: 1, doktorId: 1, receteNo: 'RX-2026-0001', raporluMu: true, raporBaslangic: '2026-11-17', raporBitis: '2026-12-11', kontrolTarihi: '2026-12-08' },
    2: { hastaId: 3, doktorId: 1, receteNo: null, raporluMu: false },
  }
  const kalemler = [
    { receteKalemId: 1, receteId: 1, ilacId: 1, barkod: '8699569090717', ilacAd: 'Glifor 1000 mg', form: 'TABLET', dozMiktari: 1, gunlukDozSayisi: 2, toplamAdet: 60, kalanAdet: 6, kritikStokAdet: 10, tedaviBitis: '2026-12-11', aktifMi: true },
    { receteKalemId: 2, receteId: 1, ilacId: 3, barkod: '8699540090019', ilacAd: 'Delix 5 mg', form: 'TABLET', dozMiktari: 1, gunlukDozSayisi: 1, toplamAdet: 28, kalanAdet: 8, kritikStokAdet: 5, tedaviBitis: '2026-12-11', aktifMi: true },
  ]
  const bildirimListesi = [
    { bildirimId: 11, kullaniciId: 2, tur: 'DOZ', mesaj: 'Doz zamanı (08:00): Glifor 1000 mg, 1 tablet, tok karnına.', okunduMu: false, dozId: 101, olusturmaZamani: `${bugun}T07:55:00` },
    { bildirimId: 12, kullaniciId: 2, tur: 'RAPOR', mesaj: 'Kontrol randevusu 08.12.2026 (7 gün kaldı, Dr. Can Öztürk).', okunduMu: true, dozId: null, olusturmaZamani: `${bugun}T06:00:00` },
    { bildirimId: 13, kullaniciId: 3, tur: 'DOZ', mesaj: 'Yakın bildirimi', okunduMu: false, dozId: 101, olusturmaZamani: `${bugun}T08:20:00` },
  ]
  const cagrilar = []

  function yetkiSeviyesi(receteId, kullaniciId) {
    const r = receteler[receteId]
    if (!roller[kullaniciId] || !r) return 0
    if (roller[kullaniciId] === 'ADMIN' || doktorlar[r.doktorId]?.kullaniciId === kullaniciId) return 2
    if (hastalar[r.hastaId].kullaniciId === kullaniciId) return 1
    if (yakinlar.some((y) => y.hastaId === r.hastaId && y.kullaniciId === kullaniciId && y.onay)) return 1
    return 0
  }

  function satir(receteId, k) {
    const r = receteler[receteId]
    const d = doktorlar[r.doktorId]
    const raporKalan = gunFark(bugun, r.raporBitis)
    const kontrolKalan = r.kontrolTarihi ? gunFark(bugun, r.kontrolTarihi) : null
    const yeterlilik = Math.floor(k.kalanAdet / (k.gunlukDozSayisi * k.dozMiktari))
    const ihtiyac = k.tedaviBitis < r.raporBitis ? k.tedaviBitis : r.raporBitis
    return {
      receteId: Number(receteId),
      receteNo: r.receteNo,
      doktorId: d ? r.doktorId : null,
      doktorAdSoyad: d?.adSoyad ?? null,
      brans: d?.brans ?? null,
      kurum: d?.kurum ?? null,
      raporBaslangic: r.raporBaslangic,
      raporBitis: r.raporBitis,
      kontrolTarihi: r.kontrolTarihi ?? null,
      raporKalanGun: raporKalan,
      kontrolKalanGun: kontrolKalan,
      raporDurumu: raporKalan < 0 ? 'RAPOR_BITTI' : raporKalan <= 15 ? 'YENILEME_YAKLASIYOR' : 'GECERLI',
      kontrolDurumu: kontrolKalan === null ? 'PLANLANMADI' : kontrolKalan < 0 ? 'GECTI' : kontrolKalan <= 7 ? 'YAKLASIYOR' : 'PLANLANDI',
      ...k,
      yeterlilikGun: yeterlilik,
      tahminiBitisTarihi: gunEkle(bugun, yeterlilik),
      stokDurumu: !k.aktifMi
        ? 'PASIF'
        : k.kalanAdet <= 0
          ? 'BITTI'
          : k.kalanAdet <= k.kritikStokAdet
            ? 'KRITIK'
            : ihtiyac >= bugun && yeterlilik < gunFark(bugun, ihtiyac)
              ? 'RAPOR_BITMEDEN_BITECEK'
              : 'YETERLI',
    }
  }

  return {
    receteler,
    kalemler,
    bildirimListesi,
    cagrilar,
    async saglik() {
      return { veritabani: 'hazir' }
    },
    async hastaErisimi(hastaId, kullaniciId) {
      const rol = roller[kullaniciId]
      const h = hastalar[hastaId]
      const doktorMu = Object.values(receteler).some((r) => r.hastaId === hastaId && doktorlar[r.doktorId]?.kullaniciId === kullaniciId)
      const erisim = rol === 'ADMIN' || h?.kullaniciId === kullaniciId || yakinlar.some((y) => y.hastaId === hastaId && y.kullaniciId === kullaniciId) || doktorMu
      return { erisim: Boolean(rol && erisim), hastaVar: Boolean(h) }
    },
    async raporluIlaclar(hastaId) {
      const satirlar = Object.entries(receteler)
        .filter(([, r]) => r.raporluMu && r.hastaId === hastaId)
        .flatMap(([id]) => kalemler.filter((k) => k.receteId === Number(id)).map((k) => satir(id, k)))
      return { bugun, satirlar }
    },
    async doktorHastalari(kullaniciId) {
      const doktorId = Object.entries(doktorlar).find(([, d]) => d.kullaniciId === kullaniciId)?.[0]
      return Object.entries(receteler)
        .filter(([, r]) => r.raporluMu && String(r.doktorId) === doktorId)
        .map(([id, r]) => ({
          receteId: Number(id),
          receteNo: r.receteNo,
          hastaId: r.hastaId,
          hastaAdSoyad: hastalar[r.hastaId].ad,
          yas: 74,
          raporBaslangic: r.raporBaslangic,
          raporBitis: r.raporBitis,
          kontrolTarihi: r.kontrolTarihi,
          raporKalanGun: gunFark(bugun, r.raporBitis),
          kontrolKalanGun: r.kontrolTarihi ? gunFark(bugun, r.kontrolTarihi) : null,
          kritikStokIlacSayisi: kalemler.filter((k) => k.receteId === Number(id) && k.kalanAdet <= k.kritikStokAdet).length,
          uyumYuzdesi30Gun: 87.5,
        }))
    },
    async kontrolGuncelle({ receteId, kullaniciId, kontrolTarihi }) {
      cagrilar.push({ islem: 'kontrolGuncelle', receteId, kullaniciId, kontrolTarihi })
      const r = receteler[receteId]
      if (!r) throw sqlHatasi(50060, 'Reçete bulunamadı.')
      if (yetkiSeviyesi(receteId, kullaniciId) === 0) throw sqlHatasi(50062, 'Bu reçetenin kontrol tarihini değiştirme yetkiniz yok.')
      if (kontrolTarihi < bugun || kontrolTarihi > gunEkle(bugun, 365)) throw sqlHatasi(50064, 'Kontrol tarihi bugün ile 1 yıl sonrası arasında olmalıdır.')
      r.kontrolTarihi = kontrolTarihi
      return { receteId, kontrolTarihi }
    },
    async raporUzat({ receteId, kullaniciId, yeniBitis, kontrolTarihi }) {
      cagrilar.push({ islem: 'raporUzat', receteId, kullaniciId, yeniBitis, kontrolTarihi })
      const r = receteler[receteId]
      if (!r) throw sqlHatasi(50060, 'Reçete bulunamadı.')
      if (!r.raporluMu) throw sqlHatasi(50061, 'Reçete raporlu değil.')
      if (yetkiSeviyesi(receteId, kullaniciId) < 2) throw sqlHatasi(50062, 'Raporu yalnız reçeteyi yazan doktor uzatabilir.')
      if (yeniBitis <= r.raporBitis || yeniBitis < bugun) throw sqlHatasi(50063, 'Yeni rapor bitişi mevcut bitişten ve bugünden sonra olmalıdır.')
      const ekGun = gunFark(r.raporBitis, yeniBitis)
      r.raporBitis = yeniBitis
      if (kontrolTarihi) r.kontrolTarihi = kontrolTarihi
      const ilgili = kalemler.filter((k) => k.receteId === receteId && k.aktifMi)
      return {
        receteId,
        raporBitis: yeniBitis,
        kontrolTarihi: r.kontrolTarihi,
        eklenenDozSayisi: ilgili.reduce((t, k) => t + ekGun * k.gunlukDozSayisi, 0),
      }
    },
    async bildirimler({ kullaniciId, yalnizOkunmamis, limit }) {
      cagrilar.push({ islem: 'bildirimler', kullaniciId, yalnizOkunmamis, limit })
      const kendi = bildirimListesi.filter((b) => b.kullaniciId === kullaniciId)
      return {
        bildirimler: kendi
          .filter((b) => !yalnizOkunmamis || !b.okunduMu)
          .sort((a, b) => Number(a.okunduMu) - Number(b.okunduMu) || (a.olusturmaZamani < b.olusturmaZamani ? 1 : -1))
          .slice(0, limit)
          .map(({ kullaniciId: _k, ...b }) => ({ ...b, bildirimId: String(b.bildirimId), dozId: b.dozId === null ? null : String(b.dozId) })),
        okunmamisSayisi: kendi.filter((b) => !b.okunduMu).length,
      }
    },
    async okunduIsaretle({ kullaniciId, bildirimId }) {
      const hedef = bildirimListesi.filter((b) => b.kullaniciId === kullaniciId && (bildirimId === null || b.bildirimId === bildirimId))
      let guncellenen = 0
      for (const b of hedef) {
        if (!b.okunduMu) {
          b.okunduMu = true
          guncellenen++
        }
      }
      return { guncellenen, var: bildirimId === null || hedef.length > 0 }
    },
    async bildirimUret() {
      cagrilar.push({ islem: 'bildirimUret' })
      return { bildirimSayisi: 3 }
    },
  }
}
