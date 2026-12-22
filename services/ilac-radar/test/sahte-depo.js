// Testlerde veritabani yerine kullanilan bellek ici depo; src/veri/depo.js ile ayni arayuzu saglar.
// Fixture: test/veri/*.json (database/08_ornek_veri.sql ile uyumlu). Stok kaynagi gercekle ayni
// (src/veri/stokKaynagi.js). Yalniz test icindir; servis kodu bunu kullanmaz.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { RadarHatasi } from '../src/is/hatalar.js'
import { eczaneStogu } from '../src/veri/stokKaynagi.js'

const klasor = path.join(path.dirname(fileURLToPath(import.meta.url)), 'veri')
const oku = (ad) => JSON.parse(fs.readFileSync(path.join(klasor, ad), 'utf8'))
const ilaclar = oku('ilaclar.json').map((i, n) => ({ ...i, ilacId: n + 1 }))
const eczaneler = oku('eczaneler.json')
const HASTALAR = new Set([1, 2, 3]) // 08_ornek_veri.sql: Ayse, Elif, Deniz
// dbo.fn_HastaErisimVarMi ile uyumlu: kullanici -> erisebildigi hastalar.
// 1 admin, 2 Ayse (hasta 1), 3 Mehmet (Ayse'nin yakini), 4 doktor Can (recete yazdigi hastalar), 5 Elif (hasta 2 ve oglu Deniz, hasta 3).
const ERISIM = { 1: [1, 2, 3], 2: [1], 3: [1], 4: [1, 3], 5: [2, 3] }

const anahtar = (d) =>
  String(d).toLocaleLowerCase('tr-TR').replaceAll('ı', 'i').replaceAll('ş', 's').replaceAll('ğ', 'g').replaceAll('ü', 'u').replaceAll('ö', 'o').replaceAll('ç', 'c').trim()

export function sahteDepoOlustur() {
  let ayirtmalar = []
  const talepler = []
  let sayac = 0
  let simdi = () => Date.now()
  let saglikli = true
  let hataFirlat = false
  const aktif = (a) => ['BEKLIYOR', 'ONAYLANDI'].includes(a.durum) && a.bitis.getTime() >= simdi()
  const dolanlariKapat = () => {
    for (const a of ayirtmalar) {
      if (['BEKLIYOR', 'ONAYLANDI'].includes(a.durum) && a.bitis.getTime() < simdi()) a.durum = 'SURESI_DOLDU'
    }
  }
  const disaVer = (a) => ({
    ayirtmaKodu: a.ayirtmaKodu,
    durum: a.durum,
    eczaneKodu: a.eczaneKodu,
    barkod: a.barkod,
    adet: a.adet,
    baslangicZamani: a.baslangic.toISOString().replace('.000Z', 'Z'),
    bitisZamani: a.bitis.toISOString().replace('.000Z', 'Z'),
    kalanDakika: aktif(a) ? Math.max(0, Math.floor((a.bitis.getTime() - simdi()) / 60000)) : 0,
  })

  return {
    // --- test yardimcilari ---
    saatiIlerlet(dakika) {
      const onceki = simdi
      simdi = () => onceki() + dakika * 60000
    },
    saglikliYap(deger) {
      saglikli = deger
    },
    // --- depo arayuzu ---
    async saglikKontrol() {
      if (!saglikli) throw new RadarHatasi('VERITABANI_YOK', 'Veritabanina baglanilamadi.')
      return true
    },
    async hastaErisimi(hastaId, kullaniciId) {
      return { erisim: (ERISIM[kullaniciId] ?? []).includes(hastaId), hastaVar: HASTALAR.has(hastaId) }
    },
    async ilacBul(barkod) {
      return ilaclar.find((i) => i.barkod === barkod) ?? null
    },
    async muadilleriBul(ilacId) {
      const ilac = ilaclar.find((i) => i.ilacId === ilacId)
      return ilaclar.filter((i) => i.etkenMadde === ilac.etkenMadde && i.ilacId !== ilacId)
    },
    async eczaneBul(kod) {
      return eczaneler.find((e) => e.eczaneKodu === kod) ?? null
    },
    async eczaneleriListele(il) {
      return eczaneler.filter((e) => anahtar(e.il) === anahtar(il))
    },
    async kullanilabilirStoklar(barkodlar, kodlar) {
      dolanlariKapat()
      const sonuc = {}
      for (const b of barkodlar) {
        sonuc[b] = {}
        for (const k of kodlar) {
          const ayrilan = ayirtmalar.filter((a) => aktif(a) && a.barkod === b && a.eczaneKodu === k).reduce((t, a) => t + a.adet, 0)
          sonuc[b][k] = Math.max(0, eczaneStogu(k, b) - ayrilan)
        }
      }
      return sonuc
    },
    async ayirtmaOlustur({ barkod, eczaneKodu, adet, hastaId, sureDakika }) {
      dolanlariKapat()
      if (!HASTALAR.has(hastaId)) throw new RadarHatasi('HASTA_BULUNAMADI', `${hastaId} numarali hasta bulunamadi.`)
      const ayrilan = ayirtmalar.filter((a) => aktif(a) && a.barkod === barkod && a.eczaneKodu === eczaneKodu).reduce((t, a) => t + a.adet, 0)
      if (eczaneStogu(eczaneKodu, barkod) - ayrilan < adet) return null
      sayac += 1
      const baslangic = new Date(Math.floor(simdi() / 1000) * 1000)
      const kayit = {
        ayirtmaKodu: `AYR-T${String(sayac).padStart(4, '0')}`,
        durum: 'BEKLIYOR',
        eczaneKodu,
        barkod,
        adet,
        hastaId,
        baslangic,
        bitis: new Date(baslangic.getTime() + sureDakika * 60000),
      }
      ayirtmalar.push(kayit)
      return disaVer(kayit)
    },
    async ayirtmaGetir(kod, hastaId) {
      dolanlariKapat()
      const a = ayirtmalar.find((x) => x.ayirtmaKodu === kod && x.hastaId === hastaId)
      return a ? disaVer(a) : null
    },
    async ayirtmaIptalEt(kod, hastaId) {
      dolanlariKapat()
      const a = ayirtmalar.find((x) => x.ayirtmaKodu === kod && x.hastaId === hastaId)
      if (!a) return null
      if (!['BEKLIYOR', 'ONAYLANDI'].includes(a.durum)) return { durum: a.durum, iptalEdildi: false }
      a.durum = 'IPTAL'
      return { durum: 'IPTAL', iptalEdildi: true }
    },
    async talepKaydet({ ilacId, il, ilce }) {
      if (hataFirlat) throw new Error('talep yazilamadi')
      const eczane = eczaneler.find((e) => anahtar(e.il) === anahtar(il))
      talepler.push({
        ilacId,
        il: eczane?.il ?? il,
        ilce: eczaneler.find((e) => anahtar(e.il) === anahtar(il) && anahtar(e.ilce) === anahtar(ilce))?.ilce ?? ilce,
        zaman: new Date(simdi()),
      })
    },
    async talepHaritasi({ il, ilce }) {
      const gruplar = new Map()
      for (const t of talepler) {
        if (il && anahtar(t.il) !== anahtar(il)) continue
        if (ilce && anahtar(t.ilce) !== anahtar(ilce)) continue
        const anah = `${t.il}|${t.ilce}|${t.ilacId}`
        const ilac = ilaclar.find((i) => i.ilacId === t.ilacId)
        const g = gruplar.get(anah) ?? { il: t.il, ilce: t.ilce, ilacId: t.ilacId, ilacAd: ilac.ad, etkenMadde: ilac.etkenMadde, talepSayisi: 0, karsilanmayanSayisi: 0, sonTalepZamani: null }
        g.talepSayisi += 1
        g.karsilanmayanSayisi += 1
        g.sonTalepZamani = t.zaman.toISOString()
        gruplar.set(anah, g)
      }
      return [...gruplar.values()].sort((a, b) => b.karsilanmayanSayisi - a.karsilanmayanSayisi)
    },
    talepSayisi: () => talepler.length,
    talepYazmayiBozGeriAl(deger) {
      hataFirlat = deger
    },
  }
}
