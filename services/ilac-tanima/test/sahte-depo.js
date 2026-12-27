// Bellek içi sahte depo ve sahte AI: src/veri/depo.js ve src/is/ai.js ile aynı arayüz. Yalnız testlerde kullanılır.

const sqlHatasi = (numara, mesaj) => Object.assign(new Error(mesaj), { number: numara })

export function sahteDepoOlustur() {
  const ilaclar = [
    { ilacId: 1, barkod: '8699569090717', ad: 'Glifor 1000 mg', etkenMadde: 'Metformin', atcKodu: 'A10BA02', form: 'TABLET', doz: '1000 mg', uretici: 'Bilim İlaç', receteTuru: 'NORMAL', aktifMi: true },
    { ilacId: 2, barkod: '8699525095015', ad: 'Glukofen 1000 mg', etkenMadde: 'Metformin', atcKodu: 'A10BA02', form: 'TABLET', doz: '1000 mg', uretici: 'Merck', receteTuru: 'NORMAL', aktifMi: true },
    { ilacId: 4, barkod: '8699514010103', ad: 'Parol 500 mg', etkenMadde: 'Parasetamol', atcKodu: 'N02BE01', form: 'TABLET', doz: '500 mg', uretici: 'Atabay', receteTuru: 'RECETESIZ', aktifMi: true },
    { ilacId: 5, barkod: '8699522520015', ad: 'Calpol 120 mg/5 ml', etkenMadde: 'Parasetamol', atcKodu: 'N02BE01', form: 'SURUP', doz: '120 mg/5 ml', uretici: 'GSK', receteTuru: 'RECETESIZ', aktifMi: true },
  ]
  const prospektus = {
    1: { endikasyon: 'Tip 2 diyabette kan şekerinin kontrolü.', kullanimSekli: 'Günde 2 kez, sabah ve akşam yemekle birlikte.', aclikTokluk: 'TOK', yanEtkiler: 'Bulantı, ishal, metalik tat.', uyarilar: 'Böbrek yetmezliğinde kullanılmaz.', kaynak: 'TİTCK KÜB/KT', guncellemeTarihi: '2026-12-01' },
    4: { endikasyon: 'Ağrı ve ateş.', kullanimSekli: '4-6 saat arayla, günde en fazla 4 kez.', aclikTokluk: 'FARKETMEZ', yanEtkiler: 'Nadiren alerjik reaksiyon.', uyarilar: 'Karaciğer hastalığında doz aşılmamalı.', kaynak: 'TİTCK KÜB/KT', guncellemeTarihi: '2026-12-01' },
  }
  const belgeler = {}
  const ozetler = new Map()
  const loglar = []
  const cagrilar = []
  const durumlu = (i) => ({ ...i, prospektusVar: Boolean(prospektus[i.ilacId]), resmiBelgeVar: Boolean(belgeler[i.ilacId]) })

  return {
    loglar,
    cagrilar,
    belgeler,
    ozetler,
    async saglik() {
      return { veritabani: 'hazir' }
    },
    async barkodla(barkod, gtin) {
      const i = ilaclar.find((x) => x.barkod === barkod || x.barkod === gtin)
      return i ? durumlu(i) : null
    },
    async ilacGetir(id) {
      const i = ilaclar.find((x) => x.ilacId === id)
      return i ? durumlu(i) : null
    },
    async adlaAra(ad, doz) {
      cagrilar.push({ islem: 'adlaAra', ad, doz })
      const ilk = ad.split(/\s+/)[0].toLocaleLowerCase('tr')
      const dozRakam = (doz ?? '').match(/\d+/)?.[0]
      let l = ilaclar.filter((i) => i.ad.toLocaleLowerCase('tr').startsWith(ilk))
      if (dozRakam && l.some((i) => i.ad.includes(dozRakam))) l = l.filter((i) => i.ad.includes(dozRakam))
      return l.map(durumlu)
    },
    async prospektusKaynaklari(id) {
      return { belge: belgeler[id] ?? null, prospektus: prospektus[id] ?? null }
    },
    async ozetGetir(id, sha, model) {
      return ozetler.get(`${id}|${sha}|${model}`) ?? null
    },
    async sonOzetGetir(id) {
      const kayit = [...ozetler.entries()].reverse().find(([anahtar]) => anahtar.startsWith(`${id}|`))
      return kayit ? kayit[1] : null
    },
    async ozetKaydet(id, sha, model, ozet) {
      ozetler.set(`${id}|${sha}|${model}`, ozet)
    },
    async prospektusYoksaKaydet(id, kayit) {
      if (prospektus[id] || !kayit) return false
      prospektus[id] = { ...kayit, guncellemeTarihi: '2026-12-27' }
      return true
    },
    async belgeKaydet(b) {
      cagrilar.push({ islem: 'belgeKaydet', ...b })
      if (!ilaclar.some((i) => i.ilacId === b.ilacId)) throw sqlHatasi(50121, 'İlaç bulunamadı.')
      belgeler[b.ilacId] = { belgeTuru: b.belgeTuru, kaynakUrl: b.kaynakUrl, belgeTarihi: b.belgeTarihi, metin: b.metin }
    },
    async belgeSistemKaydet(b) {
      cagrilar.push({ islem: 'belgeSistemKaydet', ilacId: b.ilacId })
      if (!belgeler[b.ilacId]) belgeler[b.ilacId] = { belgeTuru: b.belgeTuru, kaynakUrl: b.kaynakUrl, belgeTarihi: b.belgeTarihi, metin: b.metin }
    },
    async tanimaLogla(k) {
      loglar.push(k)
    },
  }
}

export function sahteAiOlustur() {
  const ai = {
    model: 'sahte-model',
    cagrilar: [],
    gorselYaniti: { ilacMi: true, barkod: null, gtin: null, ilacAdi: 'Parol', doz: '500 mg', form: 'tablet', uretici: 'Atabay', guven: 0.9 },
    ozetHatasi: null,
    async gorselOku(g) {
      ai.cagrilar.push({ islem: 'gorselOku', mimeType: g.mimeType, boyut: g.base64.length })
      return ai.gorselYaniti
    },
    async prospektusOzetle(p) {
      ai.cagrilar.push({ islem: 'prospektusOzetle', ...p })
      if (ai.ozetHatasi) throw ai.ozetHatasi
      return {
        neIcinKullanilir: 'Ağrıyı ve ateşi azaltmak için kullanılır.',
        nasilKullanilir: '4-6 saat arayla alınır, günde 4 kezden fazla alınmaz.',
        acTok: 'FARKETMEZ',
        onemliUyarilar: ['Karaciğer hastalığınız varsa dozu aşmayın.'],
        sikYanEtkiler: ['Nadiren alerji'],
        kimlerKullanmamali: [],
        hemenDoktoraBasvurun: ['Ciltte kızarıklık ve kaşıntı olursa'],
        etkilesimler: [],
        saklama: null,
      }
    },
  }
  return ai
}
