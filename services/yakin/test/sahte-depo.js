// Bellek içi sahte depo: src/veri/depo.js ile aynı arayüz. Yalnız testlerde kullanılır.
// fn_YakinYonetimYetkisi, fn_IlacEklemeYetkisi, fn_YakinYetkiMatrisi, sp_HastaYakin* ve sp_KendiIlacimiEkle'nin
// temel kurallarını modeller. SQL hataları mssql sürücüsündeki gibi `number` alanı taşır.

const sqlHatasi = (numara, mesaj) => Object.assign(new Error(mesaj), { number: numara })

export function sahteDepoOlustur({ bugun = '2026-12-21' } = {}) {
  const kullanicilar = {
    1: { rol: 'ADMIN', ad: 'Arda Karakaya', eposta: 'admin@eilac.local' },
    2: { rol: 'HASTA', ad: 'Ayşe Yılmaz', eposta: 'ayse@eilac.local' },
    3: { rol: 'YAKIN', ad: 'Mehmet Yılmaz', eposta: 'mehmet@eilac.local' },
    4: { rol: 'DOKTOR', ad: 'Can Öztürk', eposta: 'dr.can@eilac.local' },
    5: { rol: 'HASTA', ad: 'Elif Demir', eposta: 'elif@eilac.local' },
  }
  const hastalar = {
    1: { kullaniciId: 2, ad: 'Ayşe Yılmaz', yas: 74, onayModu: 'ORTAK' },
    2: { kullaniciId: 5, ad: 'Elif Demir', yas: 32, onayModu: 'HASTA' },
    3: { kullaniciId: null, ad: 'Deniz Demir', yas: 1, onayModu: 'YAKIN' },
    4: { kullaniciId: 3, ad: 'Mehmet Yılmaz', yas: 48, onayModu: 'HASTA' },
  }
  let sonYakinId = 2
  const yakinlar = [
    { id: 1, hastaId: 1, kullaniciId: 3, iliski: 'COCUK', onay: true, ilac: true, yonetim: false, bildirim: true },
    { id: 2, hastaId: 3, kullaniciId: 5, iliski: 'EBEVEYN', onay: true, ilac: true, yonetim: true, bildirim: true },
  ]
  const ilaclar = { 1: { ad: 'Glifor 1000 mg', barkod: '8699569090717', form: 'TABLET' }, 4: { ad: 'Parol 500 mg', barkod: '8699514010103', form: 'TABLET' } }
  const dozlar = [
    { dozId: 101, hastaId: 1, ilacId: 1, saat: '08:00', durum: 'ALINDI', isaretleyen: 2, gecikme: 0 },
    { dozId: 102, hastaId: 1, ilacId: 1, saat: '13:00', durum: 'BEKLIYOR', isaretleyen: null, gecikme: 45 },
    { dozId: 103, hastaId: 1, ilacId: 4, saat: '09:00', durum: 'KACIRILDI', isaretleyen: null, gecikme: 0 },
    { dozId: 104, hastaId: 1, ilacId: 1, saat: '20:00', durum: 'BEKLIYOR', isaretleyen: null, gecikme: 0 },
    { dozId: 201, hastaId: 3, ilacId: 4, saat: '08:00', durum: 'GEC_ALINDI', isaretleyen: 5, gecikme: 0 },
  ]
  const kalemler = []
  const cagrilar = []

  const aktifRol = (k) => kullanicilar[k]?.rol ?? null
  const yakin = (h, k) => yakinlar.find((y) => y.hastaId === h && y.kullaniciId === k)
  const kendisi = (h, k) => hastalar[h]?.kullaniciId === k
  const yonetir = (h, k) => aktifRol(k) === 'ADMIN' || kendisi(h, k) || Boolean(yakin(h, k)?.yonetim)
  const ilacEkler = (h, k) => aktifRol(k) === 'ADMIN' || kendisi(h, k) || Boolean(yakin(h, k)?.ilac)
  const erisim = (h, k) => aktifRol(k) === 'ADMIN' || kendisi(h, k) || Boolean(yakin(h, k))
  function dozOnayi(h, k) {
    const mod = hastalar[h].onayModu
    if (kendisi(h, k)) return ['HASTA', 'ORTAK', 'KRITIKTE_YAKIN'].includes(mod) ? 'EVET' : 'HAYIR'
    const y = yakin(h, k)
    if (!y?.onay) return 'HAYIR'
    return mod === 'YAKIN' || mod === 'ORTAK' ? 'EVET' : mod === 'KRITIKTE_YAKIN' ? 'GECIKMEDE' : 'HAYIR'
  }
  function onayModuKontrol(h, mod) {
    if (!['HASTA', 'YAKIN', 'ORTAK', 'KRITIKTE_YAKIN'].includes(mod)) throw sqlHatasi(50106, 'Onay modu geçersiz.')
    if (!hastalar[h].kullaniciId && mod !== 'YAKIN') throw sqlHatasi(50107, 'Hesabı olmayan hasta için onay modu yalnız YAKIN olabilir.')
    if (['YAKIN', 'KRITIKTE_YAKIN'].includes(mod) && !yakinlar.some((y) => y.hastaId === h && y.onay)) {
      throw sqlHatasi(50107, 'Bu onay modu için en az bir onay yetkili yakın gerekir.')
    }
  }
  function veliKontrol(h) {
    if (!hastalar[h].kullaniciId && !yakinlar.some((y) => y.hastaId === h && y.yonetim)) {
      throw sqlHatasi(50107, 'Hesabı olmayan hastanın en az bir yönetici yakını (veli / vasi) kalmalıdır.')
    }
  }
  const hastaVarMi = (h) => {
    if (!hastalar[h]) throw sqlHatasi(50100, 'Hasta bulunamadı.')
  }

  return {
    cagrilar,
    yakinlar,
    hastalar,
    kalemler,
    async saglik() {
      return { veritabani: 'hazir' }
    },
    async bugun() {
      return bugun
    },
    async hastaErisimi(h, k) {
      return { erisim: erisim(h, k), hastaVar: Boolean(hastalar[h]) }
    },
    async hastalarim(k) {
      const admin = aktifRol(k) === 'ADMIN'
      return Object.entries(hastalar)
        .filter(([h, x]) => admin || x.kullaniciId === k || yakin(Number(h), k))
        .map(([h, x]) => {
          const id = Number(h)
          return {
            hastaId: id,
            adSoyad: x.ad,
            dogumTarihi: '1952-04-12',
            yas: x.yas,
            onayModu: x.onayModu,
            taraf: x.kullaniciId === k ? 'HASTA' : yakin(id, k) ? 'YAKIN' : 'ADMIN',
            iliski: yakin(id, k)?.iliski ?? null,
            benimYetkilerim: { dozOnay: dozOnayi(id, k), ilacEkler: ilacEkler(id, k), yakinYonetir: yonetir(id, k) },
            uyumYuzdesi30Gun: 82.5,
            bugunDozlari: dozlar.filter((d) => d.hastaId === id).map((d) => ({ durum: d.durum, gecikmeDakika: d.gecikme })),
          }
        })
        .sort((a, b) => Number(b.taraf === 'HASTA') - Number(a.taraf === 'HASTA') || a.adSoyad.localeCompare(b.adSoyad, 'tr'))
    },
    async durum(h, k, gun) {
      cagrilar.push({ islem: 'durum', h, k, gun })
      return {
        bugun,
        hasta: { hastaId: h, adSoyad: hastalar[h].ad, yas: hastalar[h].yas, onayModu: hastalar[h].onayModu },
        dozlar: dozlar
          .filter((d) => d.hastaId === h)
          .map((d) => ({
            dozId: d.dozId,
            ilacId: d.ilacId,
            ilacAd: ilaclar[d.ilacId].ad,
            dozMiktari: 1,
            dozMetni: '1 tablet',
            aclikTokluk: 'TOK',
            orijinalZaman: `${bugun}T${d.saat}:00`,
            planlananZaman: `${bugun}T${d.saat}:00`,
            gerceklesenZaman: d.durum.includes('ALINDI') ? `${bugun}T${d.saat}:10` : null,
            durum: d.durum,
            kaydirmaDakika: 0,
            uyariSayisi: 0,
            gecikmeDakika: d.gecikme,
            isaretleyen: d.isaretleyen
              ? { kullaniciId: d.isaretleyen, adSoyad: kullanicilar[d.isaretleyen].ad, kendisiMi: hastalar[h].kullaniciId === d.isaretleyen }
              : null,
            onaylayabilirMi: d.durum === 'BEKLIYOR' && dozOnayi(h, k) !== 'HAYIR' && (dozOnayi(h, k) === 'EVET' || d.gecikme > 30),
          })),
        gunluk: [{ gun: bugun, planlanan: 4, zamaninda: 1, gec: 0, kacirilan: 1, bekleyen: 2 }],
        uyum30: 82.5,
      }
    },
    async yakinMatrisi(h) {
      const x = hastalar[h]
      const satirlar = []
      if (x.kullaniciId) {
        const u = kullanicilar[x.kullaniciId]
        satirlar.push({ taraf: 'HASTA', kullaniciId: x.kullaniciId, hastaYakinId: null, iliski: null, adSoyad: u.ad, eposta: u.eposta, dozOnay: dozOnayi(h, x.kullaniciId), gorur: true, ilacEkler: true, yakinYonetir: true, bildirimAlir: true, eklenmeTarihi: '2026-12-01' })
      }
      for (const y of yakinlar.filter((y) => y.hastaId === h)) {
        const u = kullanicilar[y.kullaniciId]
        satirlar.push({ taraf: 'YAKIN', kullaniciId: y.kullaniciId, hastaYakinId: y.id, iliski: y.iliski, adSoyad: u.ad, eposta: u.eposta, dozOnay: dozOnayi(h, y.kullaniciId), gorur: true, ilacEkler: y.ilac, yakinYonetir: y.yonetim, bildirimAlir: y.bildirim, eklenmeTarihi: '2026-12-01' })
      }
      return { hastaAdSoyad: x.ad, onayModu: x.onayModu, hesabiVarMi: Boolean(x.kullaniciId), satirlar }
    },
    async yetkilerim(h, k) {
      return { dozOnay: dozOnayi(h, k), ilacEkler: ilacEkler(h, k), yakinYonetir: yonetir(h, k) }
    },
    async yakinEkle({ hastaId, islemYapanId, eposta, iliski, onayYetkisi, ilacEklemeYetkisi, yakinYonetimYetkisi, bildirimAlir }) {
      cagrilar.push({ islem: 'yakinEkle', hastaId, islemYapanId, eposta })
      hastaVarMi(hastaId)
      if (!yonetir(hastaId, islemYapanId)) throw sqlHatasi(50101, 'Bu hastanın yakın listesini değiştirme yetkiniz yok.')
      const k = Number(Object.keys(kullanicilar).find((id) => kullanicilar[id].eposta === eposta))
      if (!k) throw sqlHatasi(50102, 'Bu e-posta ile kayıtlı aktif kullanıcı yok. Yakınınız önce uygulamaya kaydolmalıdır.')
      if (kendisi(hastaId, k)) throw sqlHatasi(50103, 'Hasta kendisini yakın olarak ekleyemez.')
      if (yakin(hastaId, k)) throw sqlHatasi(50104, 'Bu kişi zaten yakın listesinde.')
      sonYakinId += 1
      yakinlar.push({ id: sonYakinId, hastaId, kullaniciId: k, iliski, onay: onayYetkisi, ilac: ilacEklemeYetkisi, yonetim: yakinYonetimYetkisi, bildirim: bildirimAlir })
      return { hastaYakinId: sonYakinId }
    },
    async yakinGuncelle({ hastaId, islemYapanId, yakinKullaniciId, ...g }) {
      hastaVarMi(hastaId)
      if (!yonetir(hastaId, islemYapanId)) throw sqlHatasi(50101, 'Bu hastanın yakın yetkilerini değiştirme yetkiniz yok.')
      const y = yakin(hastaId, yakinKullaniciId)
      if (!y) throw sqlHatasi(50105, 'Yakın bulunamadı.')
      const eski = { ...y }
      if (g.iliski !== null) y.iliski = g.iliski
      if (g.onayYetkisi !== null) y.onay = g.onayYetkisi
      if (g.ilacEklemeYetkisi !== null) y.ilac = g.ilacEklemeYetkisi
      if (g.yakinYonetimYetkisi !== null) y.yonetim = g.yakinYonetimYetkisi
      if (g.bildirimAlir !== null) y.bildirim = g.bildirimAlir
      try {
        veliKontrol(hastaId)
        onayModuKontrol(hastaId, hastalar[hastaId].onayModu)
      } catch (e) {
        Object.assign(y, eski)
        throw e
      }
    },
    async yakinKaldir({ hastaId, islemYapanId, yakinKullaniciId }) {
      hastaVarMi(hastaId)
      if (islemYapanId !== yakinKullaniciId && !yonetir(hastaId, islemYapanId)) throw sqlHatasi(50101, 'Bu yakını listeden çıkarma yetkiniz yok.')
      const i = yakinlar.findIndex((y) => y.hastaId === hastaId && y.kullaniciId === yakinKullaniciId)
      if (i < 0) throw sqlHatasi(50105, 'Yakın bulunamadı.')
      const [silinen] = yakinlar.splice(i, 1)
      try {
        veliKontrol(hastaId)
        onayModuKontrol(hastaId, hastalar[hastaId].onayModu)
      } catch (e) {
        yakinlar.splice(i, 0, silinen)
        throw e
      }
    },
    async onayModuGuncelle({ hastaId, islemYapanId, onayModu }) {
      hastaVarMi(hastaId)
      if (!yonetir(hastaId, islemYapanId)) throw sqlHatasi(50101, 'Bu hastanın onay modunu değiştirme yetkiniz yok.')
      onayModuKontrol(hastaId, onayModu)
      hastalar[hastaId].onayModu = onayModu
    },
    async ilaclar(h) {
      return kalemler.filter((k) => k.hastaId === h && k.aktifMi !== false)
    },
    async barkodlaIlac(barkod) {
      const kisa = barkod.length === 14 && barkod.startsWith('0') ? barkod.slice(1) : barkod
      const id = Object.keys(ilaclar).find((i) => [barkod, kisa].includes(ilaclar[i].barkod))
      return id ? { ilacId: Number(id), ad: ilaclar[id].ad } : null
    },
    async ilacEkle(g) {
      cagrilar.push({ islem: 'ilacEkle', ...g })
      hastaVarMi(g.hastaId)
      if (!ilacEkler(g.hastaId, g.islemYapanId)) throw sqlHatasi(50101, 'Bu hastaya ilaç ekleme yetkiniz yok.')
      if (!ilaclar[g.ilacId]) throw sqlHatasi(50108, 'İlaç bulunamadı veya piyasada değil.')
      const gun = Math.round((Date.parse(g.bitisTarihi) - Date.parse(g.baslangicTarihi)) / 86400000) + 1
      const kalem = { receteKalemId: 100 + kalemler.length, receteId: 50 + kalemler.length, hastaId: g.hastaId, ilacId: g.ilacId, ilacAd: ilaclar[g.ilacId].ad, saatler: g.saatler, aktifMi: true, ekleyen: { kaynak: kendisi(g.hastaId, g.islemYapanId) ? 'HASTA' : 'YAKIN', adSoyad: kullanicilar[g.islemYapanId].ad } }
      kalemler.push(kalem)
      return { receteId: kalem.receteId, receteKalemId: kalem.receteKalemId, eklenenDoz: gun * g.gunlukDozSayisi }
    },
    async ilacKaldir({ hastaId, islemYapanId, receteKalemId }) {
      hastaVarMi(hastaId)
      if (!ilacEkler(hastaId, islemYapanId)) throw sqlHatasi(50101, 'Bu hastanın ilaç listesini değiştirme yetkiniz yok.')
      const kalem = kalemler.find((k) => k.receteKalemId === receteKalemId && k.hastaId === hastaId && k.aktifMi !== false)
      if (!kalem) throw sqlHatasi(50110, 'İlaç kaydı bulunamadı veya zaten kaldırılmış.')
      kalem.aktifMi = false
      return { receteKalemId, ilacAd: kalem.ilacAd }
    },
  }
}
