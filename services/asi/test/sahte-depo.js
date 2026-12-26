// Bellek içi sahte depo: src/veri/depo.js ile aynı arayüz. Yalnız testlerde kullanılır.
// sp_AsiTakvimiOlustur (aktif 2026 tanımları), vw_AsiTakvimiDetay durum hesabı, fn_AsiYazmaYetkisi ve
// sp_AsiUygulandiIsaretle / sp_AsiGeriAl kurallarını modeller. SQL hataları `number` alanı taşır.
import { dozListesi } from '../src/is/takvim2026.js'

const sqlHatasi = (numara, mesaj) => Object.assign(new Error(mesaj), { number: numara })
const gunFark = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000)
function ayEkle(t, ay) {
  const d = new Date(`${t}T00:00:00Z`)
  const gun = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() + ay)
  const son = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
  d.setUTCDate(Math.min(gun, son))
  return d.toISOString().slice(0, 10)
}

export function sahteDepoOlustur({ bugun = '2026-12-21' } = {}) {
  const roller = { 1: 'ADMIN', 2: 'HASTA', 3: 'YAKIN', 4: 'DOKTOR', 5: 'HASTA' }
  const hastalar = {
    1: { kullaniciId: 2, adSoyad: 'Ayşe Yılmaz', dogumTarihi: '1952-04-12', yas: 74, cinsiyet: 'K' },
    2: { kullaniciId: 5, adSoyad: 'Elif Demir', dogumTarihi: '1994-09-30', yas: 32, cinsiyet: 'K' },
    3: { kullaniciId: null, adSoyad: 'Deniz Demir', dogumTarihi: ayEkle(bugun, -14), yas: 1, cinsiyet: 'E' },
    4: { kullaniciId: 3, adSoyad: 'Mehmet Yılmaz', dogumTarihi: '1978-03-20', yas: 48, cinsiyet: 'E' },
  }
  const yakinlar = [
    { hastaId: 1, kullaniciId: 3, iliski: 'COCUK', onay: true },
    { hastaId: 3, kullaniciId: 5, iliski: 'EBEVEYN', onay: true },
  ]
  const tanimlar = dozListesi().map((d, i) => ({ asiTanimId: i + 1, ...d }))
  const kayitlar = []
  const cagrilar = []
  let sonId = 0

  const yakin = (h, k) => yakinlar.find((y) => y.hastaId === h && y.kullaniciId === k)
  const erisim = (h, k) => roller[k] === 'ADMIN' || hastalar[h]?.kullaniciId === k || Boolean(yakin(h, k))
  const yazabilir = (h, k) => roller[k] === 'ADMIN' || hastalar[h]?.kullaniciId === k || Boolean(yakin(h, k)?.onay)
  function takipDurumu(k) {
    if (k.durum === 'UYGULANDI') return 'YAPILDI'
    if (k.durum === 'ATLANDI') return 'ATLANDI'
    if (k.planlananTarih < bugun) return 'GECIKTI'
    if (gunFark(bugun, k.planlananTarih) <= 14) return 'YAKLASIYOR'
    return 'PLANLANDI'
  }
  function kisi(h, k) {
    const x = hastalar[h]
    return {
      hastaId: h,
      adSoyad: x.adSoyad,
      dogumTarihi: x.dogumTarihi,
      yas: x.yas,
      yasAy: x.yas * 12,
      cinsiyet: x.cinsiyet,
      taraf: x.kullaniciId === k ? 'KENDISI' : yakin(h, k) ? 'YAKIN' : 'DIGER',
      iliski: yakin(h, k)?.iliski ?? null,
      isaretleyebilir: yazabilir(h, k),
    }
  }
  function takvimHazirlaSenkron(h) {
    let n = 0
    for (const t of tanimlar) {
      if (kayitlar.some((k) => k.hastaId === h && k.asiTanimId === t.asiTanimId)) continue
      sonId += 1
      kayitlar.push({ asiKaydiId: sonId, hastaId: h, asiTanimId: t.asiTanimId, planlananTarih: ayEkle(hastalar[h].dogumTarihi, t.ay), durum: 'PLANLANDI', uygulananTarih: null, kurum: null })
      n += 1
    }
    for (const k of kayitlar) if (k.hastaId === h && k.durum === 'PLANLANDI' && k.planlananTarih < bugun) k.durum = 'GECIKTI'
    return n
  }

  // Örnek veri: Deniz'in 12. aya kadarki aşıları yapılmış, Suçiçeği I gecikmede (08_ornek_veri.sql ile aynı).
  takvimHazirlaSenkron(3)
  for (const k of kayitlar) {
    const t = tanimlar[k.asiTanimId - 1]
    if (k.planlananTarih <= bugun && t.kod !== 'VAR') Object.assign(k, { durum: 'UYGULANDI', uygulananTarih: k.planlananTarih, kurum: 'Kadıköy ASM' })
  }

  return {
    cagrilar,
    kayitlar,
    async saglik() {
      return { veritabani: 'hazir' }
    },
    async hastaErisimi(h, k) {
      return { erisim: erisim(h, k), hastaVar: Boolean(hastalar[h]) }
    },
    async erisilenKisiler(k) {
      return Object.keys(hastalar)
        .map(Number)
        .filter((h) => hastalar[h].kullaniciId === k || yakin(h, k))
        .map((h) => kisi(h, k))
    },
    async hastaBilgisi(h, k) {
      return kisi(h, k)
    },
    async takvimHazirla(h) {
      cagrilar.push({ islem: 'takvimHazirla', h })
      return takvimHazirlaSenkron(h)
    },
    async asiKayitlari(h) {
      return kayitlar
        .filter((k) => k.hastaId === h)
        .map((k) => {
          const t = tanimlar[k.asiTanimId - 1]
          return {
            asiKaydiId: k.asiKaydiId,
            kod: t.kod,
            asiAd: t.ad,
            dozSirasi: t.sira,
            dozEtiketi: t.etiket,
            onerilenAy: t.ay,
            aciklama: null,
            planlananTarih: k.planlananTarih,
            uygulananTarih: k.uygulananTarih,
            uygulayanKurum: k.kurum,
            takipDurumu: takipDurumu(k),
            kalanGun: gunFark(bugun, k.planlananTarih),
          }
        })
        .sort((a, b) => a.planlananTarih.localeCompare(b.planlananTarih))
    },
    async asiKaydiHastasi(a) {
      return kayitlar.find((k) => k.asiKaydiId === a)?.hastaId ?? null
    },
    async uygulandi({ asiKaydiId, kullaniciId, uygulananTarih, kurum }) {
      cagrilar.push({ islem: 'uygulandi', asiKaydiId, kullaniciId, uygulananTarih, kurum })
      const k = kayitlar.find((x) => x.asiKaydiId === asiKaydiId)
      if (!k) throw sqlHatasi(50110, 'Aşı kaydı bulunamadı.')
      if (!yazabilir(k.hastaId, kullaniciId)) throw sqlHatasi(50111, 'Bu aşı kaydını değiştirme yetkiniz yok.')
      if (uygulananTarih > bugun) throw sqlHatasi(50112, 'Uygulama tarihi ileri bir tarih olamaz.')
      if (uygulananTarih < hastalar[k.hastaId].dogumTarihi) throw sqlHatasi(50112, 'Uygulama tarihi doğum tarihinden önce olamaz.')
      if (k.durum === 'UYGULANDI') throw sqlHatasi(50113, 'Bu aşı zaten uygulandı olarak işaretli.')
      Object.assign(k, { durum: 'UYGULANDI', uygulananTarih, kurum })
    },
    async geriAl({ asiKaydiId, kullaniciId }) {
      const k = kayitlar.find((x) => x.asiKaydiId === asiKaydiId)
      if (!yazabilir(k.hastaId, kullaniciId)) throw sqlHatasi(50111, 'Bu aşı kaydını değiştirme yetkiniz yok.')
      if (!['UYGULANDI', 'ATLANDI'].includes(k.durum)) throw sqlHatasi(50113, 'Yalnız uygulandı veya atlandı işaretli aşı geri alınabilir.')
      Object.assign(k, { durum: k.planlananTarih < bugun ? 'GECIKTI' : 'PLANLANDI', uygulananTarih: null, kurum: null })
      return k.durum
    },
    async bildirimUret() {
      cagrilar.push({ islem: 'bildirimUret' })
      return { bildirimSayisi: 2 }
    },
  }
}
