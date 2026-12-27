// Testlerde veritabani yerine kullanilan bellek ici depo; src/veri/depo.js ile ayni arayuzu saglar.
// Fixture: test/veri/*.json (database/08_ornek_veri.sql ile uyumlu). Stok kaynagi gercekle ayni
// (src/veri/stokKaynagi.js; istenirse uzak kaynak verilir). Yalniz test icindir; servis kodu bunu kullanmaz.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { RadarHatasi } from '../src/is/hatalar.js'
import { yerelKaynak, yerelStokYenile } from '../src/veri/stokKaynagi.js'

const klasor = path.join(path.dirname(fileURLToPath(import.meta.url)), 'veri')
const oku = (ad) => JSON.parse(fs.readFileSync(path.join(klasor, ad), 'utf8'))
const ilaclar = oku('ilaclar.json').map((i, n) => ({ ...i, ilacId: n + 1 }))
const eczanelerKaynak = oku('eczaneler.json')
const HASTALAR = new Set([1, 2, 3, 4, 5]) // Ayse, Elif, Deniz, Mehmet, Dr. Can (26_doktor_hasta_ayirtma.sql)
// 08_ornek_veri.sql: kalem 1 Glifor / Hasta 1, kalem 2 Delix / Hasta 1, kalem 3 Largopen / Hasta 3
const KALEMLER = [
  { receteKalemId: 1, hastaId: 1, ilacId: 1, barkod: '8699569090717', aktifMi: true, baslangicTarihi: '2026-01-01', bitisTarihi: '2027-12-31' },
  { receteKalemId: 2, hastaId: 1, ilacId: 3, barkod: '8699540090019', aktifMi: true, baslangicTarihi: '2026-01-01', bitisTarihi: '2027-12-31' },
  { receteKalemId: 3, hastaId: 3, ilacId: 6, barkod: '8699525010018', aktifMi: true, baslangicTarihi: '2026-01-01', bitisTarihi: '2027-12-31' },
]
const HASTA_AD = { 1: 'Ayşe Yılmaz', 2: 'Elif Demir', 3: 'Deniz Demir', 4: 'Mehmet Yılmaz', 5: 'Can Öztürk' }
// dbo.Hasta.KullaniciId -> HastaId (Ayse=2, Elif=5, Mehmet=3, Doktor=4; Deniz'in hesabi yok)
const KULLANICI_HASTA = new Map([[2, 1], [5, 2], [3, 4], [4, 5]])
const DOKTOR_HASTALARI = new Set([1, 3, 5])
const ADMIN_KULLANICI = 1

const anahtar = (d) =>
  String(d).toLocaleLowerCase('tr-TR').replaceAll('ı', 'i').replaceAll('ş', 's').replaceAll('ğ', 'g').replaceAll('ü', 'u').replaceAll('ö', 'o').replaceAll('ç', 'c').trim()

export function sahteDepoOlustur({ kaynak = yerelKaynak } = {}) {
  process.env.RADAR_STOK_KALICI = '0'
  yerelStokYenile()
  let ayirtmalar = []
  const talepler = []
  const haberler = []
  const bildirimler = []
  let haberSayac = 0
  let sayac = 0
  let simdi = () => Date.now()
  let saglikli = true
  let hataFirlat = false
  // dbo.HastaYakin: Mehmet(3) -> Hasta 1 (ilac ekleme yetkili), Elif(5) -> Hasta 3 (ilac ekleme yetkili)
  let yakinlar = [
    { hastaId: 1, kullaniciId: 3, ilacEkleme: true },
    { hastaId: 3, kullaniciId: 5, ilacEkleme: true },
  ]
  const eczaneler = eczanelerKaynak.map((e) => ({ ...e }))
  const aktif = (a) => ['BEKLIYOR', 'ONAYLANDI'].includes(a.durum) && a.bitis.getTime() >= simdi()
  const dolanlariKapat = () => {
    for (const a of ayirtmalar) {
      if (['BEKLIYOR', 'ONAYLANDI'].includes(a.durum) && a.bitis.getTime() < simdi()) a.durum = 'SURESI_DOLDU'
    }
  }
  // dbo.EczaneCalisan (18_ilacradar_eczane.sql): eczaci@eilac.local (6) ECZ-45-001'de aktif, ECZ-45-002'de pasif (gecmis);
  // eczaci2@eilac.local (7) ECZ-45-001'de aktif. Kullanici 6 ve 7 ECZACI rolundedir (dbo.fn_EczaciEczaneYetkisi).
  const calisanlar = [
    { kullaniciId: 6, eczaneKodu: 'ECZ-45-002', aktifMi: false },
    { kullaniciId: 6, eczaneKodu: 'ECZ-45-001', aktifMi: true },
    { kullaniciId: 7, eczaneKodu: 'ECZ-45-001', aktifMi: true },
  ]
  const eczaciRolunde = new Set([6, 7])
  const eczaciYetkisi = (kullaniciId, eczaneKodu) =>
    eczaciRolunde.has(kullaniciId) && calisanlar.some((c) => c.kullaniciId === kullaniciId && c.eczaneKodu === eczaneKodu && c.aktifMi)
  const stokHareketleri = []
  const disaVer = (a) => ({
    ayirtmaKodu: a.ayirtmaKodu,
    durum: a.durum,
    eczaneKodu: a.eczaneKodu,
    eczaneAd: eczaneler.find((e) => e.eczaneKodu === a.eczaneKodu)?.ad ?? a.eczaneKodu,
    barkod: a.barkod,
    ilacAd: ilaclar.find((i) => i.barkod === a.barkod)?.ad ?? a.barkod,
    adet: a.adet,
    baslangicZamani: a.baslangic.toISOString().replace('.000Z', 'Z'),
    bitisZamani: a.bitis.toISOString().replace('.000Z', 'Z'),
    kalanDakika: aktif(a) ? Math.max(0, Math.floor((a.bitis.getTime() - simdi()) / 60000)) : 0,
    ...(a.receteKalemId ? { receteKalemId: a.receteKalemId } : {}),
  })

  return {
    // --- test yardimcilari ---
    saatiIlerlet(dakika) {
      const onceki = simdi
      simdi = () => onceki() + dakika * 60000
    },
    yakinAyarla(hastaId, kullaniciId, ilacEkleme) {
      yakinlar = yakinlar.filter((y) => !(y.hastaId === hastaId && y.kullaniciId === kullaniciId))
      yakinlar.push({ hastaId, kullaniciId, ilacEkleme })
    },
    ayirtmaReceteyeBagla(kod, receteKalemId) {
      ayirtmalar.find((a) => a.ayirtmaKodu === kod).receteKalemId = receteKalemId
    },
    stokHareketleri: () => stokHareketleri.map((h) => ({ ...h })),
    ayirtmaDurumuOku: (kod) => ayirtmalar.find((a) => a.ayirtmaKodu === kod)?.durum,
    saglikliYap(deger) {
      saglikli = deger
    },
    // --- depo arayuzu ---
    async saglikKontrol() {
      if (!saglikli) throw new RadarHatasi('VERITABANI_YOK', 'Veritabanina baglanilamadi.')
      return true
    },
    async hastaIdBul(kullaniciId) {
      return KULLANICI_HASTA.get(kullaniciId) ?? null
    },
    // dbo.fn_AyirtmaYetkisi: hasta, ilac ekleme yetkili yakin, ADMIN, recete yazan doktor
    async ilacEklemeYetkisiVarMi(hastaId, kullaniciId) {
      if (kullaniciId === ADMIN_KULLANICI || KULLANICI_HASTA.get(kullaniciId) === hastaId) return true
      if (kullaniciId === 4 && DOKTOR_HASTALARI.has(hastaId)) return true
      return yakinlar.some((y) => y.hastaId === hastaId && y.kullaniciId === kullaniciId && y.ilacEkleme)
    },
    // dbo.fn_HastaErisimVarMi: hasta, herhangi bir yakin, recete yazan doktor, ADMIN
    async hastaErisimiVarMi(hastaId, kullaniciId) {
      if (kullaniciId === ADMIN_KULLANICI || KULLANICI_HASTA.get(kullaniciId) === hastaId) return true
      if (kullaniciId === 4 && DOKTOR_HASTALARI.has(hastaId)) return true
      return yakinlar.some((y) => y.hastaId === hastaId && y.kullaniciId === kullaniciId)
    },
    async ilacBul(barkod) {
      const aday = typeof barkod === 'string' && barkod.length === 14 && barkod.startsWith('0') ? barkod.slice(1)
        : typeof barkod === 'string' && barkod.length === 12 ? `0${barkod}` : barkod
      return ilaclar.find((i) => i.barkod === barkod || i.barkod === aday) ?? null
    },
    async receteKalemBul(receteKalemId) {
      return KALEMLER.find((k) => k.receteKalemId === receteKalemId) ?? null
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
    async eczaneleriTumunuListele(il) {
      const liste = il ? eczaneler.filter((e) => anahtar(e.il) === anahtar(il)) : [...eczaneler]
      return liste.sort((a, b) => a.il.localeCompare(b.il, 'tr') || a.ad.localeCompare(b.ad, 'tr'))
    },
    async eczaneKodlari() {
      return eczaneler.map((e) => e.eczaneKodu)
    },
    async eczaneEkle(kayit) {
      const eczane = {
        eczaneKodu: kayit.eczaneKodu,
        ad: kayit.ad,
        il: kayit.il,
        ilce: kayit.ilce,
        enlem: kayit.enlem,
        boylam: kayit.boylam,
        nobetciMi: Boolean(kayit.nobetciMi),
        guvenSkoru: null,
      }
      eczaneler.push(eczane)
      return eczane
    },
    async kullanilabilirStoklar(barkodlar, kodlar, { il } = {}) {
      dolanlariKapat()
      const eczaneStoklari = await kaynak.stoklar(barkodlar, kodlar, { il })
      const sonuc = {}
      for (const b of barkodlar) {
        sonuc[b] = {}
        for (const k of kodlar) {
          const stok = eczaneStoklari[b]?.[k]
          if (stok === undefined) continue // ulasilamayan eczane: anahtar yok
          const ayrilan = ayirtmalar.filter((a) => aktif(a) && a.barkod === b && a.eczaneKodu === k).reduce((t, a) => t + a.adet, 0)
          sonuc[b][k] = Math.max(0, stok - ayrilan)
        }
      }
      return sonuc
    },
    async ayirtmaOlustur({ barkod, eczaneKodu, adet, hastaId, receteKalemId, sureDakika }) {
      const eczaneStok = await kaynak.stok(eczaneKodu, barkod)
      dolanlariKapat()
      if (!HASTALAR.has(hastaId)) throw new RadarHatasi('HASTA_BULUNAMADI', `${hastaId} numarali hasta bulunamadi.`)
      const ayrilan = ayirtmalar.filter((a) => aktif(a) && a.barkod === barkod && a.eczaneKodu === eczaneKodu).reduce((t, a) => t + a.adet, 0)
      if (eczaneStok - ayrilan < adet) return null
      sayac += 1
      const baslangic = new Date(Math.floor(simdi() / 1000) * 1000)
      const kayit = {
        ayirtmaKodu: `AYR-T${String(sayac).padStart(4, '0')}`,
        durum: 'BEKLIYOR',
        eczaneKodu,
        barkod,
        adet,
        hastaId,
        receteKalemId,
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
    // dbo.IlacAyirtma + dbo.fn_EczaciEczaneYetkisi + dbo.sp_IlacStokHareketKaydet davranisi (src/veri/depo.js ile ayni sozlesme)
    async ayirtmaEczaciGecisi({ ayirtmaKodu, kullaniciId, oncekiDurumlar, yeniDurum }) {
      dolanlariKapat()
      const a = ayirtmalar.find((x) => x.ayirtmaKodu === ayirtmaKodu)
      if (!a) return { sonuc: 'YOK' }
      if (!eczaciYetkisi(kullaniciId, a.eczaneKodu)) return { sonuc: 'YETKISIZ' }
      if (!oncekiDurumlar.includes(a.durum)) return { sonuc: 'DURUM', durum: a.durum }
      const stokHareketli = yeniDurum === 'TESLIM_EDILDI' && a.receteKalemId !== undefined
      if (stokHareketli) {
        stokHareketleri.push({ receteKalemId: a.receteKalemId, hareketTipi: 'ALIM', miktar: a.adet, eczaneKodu: a.eczaneKodu, ayirtmaKodu })
      }
      a.durum = yeniDurum
      if (yeniDurum === 'TESLIM_EDILDI' && typeof kaynak.stokDus === 'function') {
        try {
          await kaynak.stokDus(a.eczaneKodu, a.barkod, a.adet)
        } catch {
          // Teslim tamam; stok bir sonraki sorguda uzlasilir.
        }
      }
      return { sonuc: 'TAMAM', durum: a.durum, stokHareketiYazildi: stokHareketli }
    },
    async hastaAyirtmalari(hastaId, { gun = 30 } = {}) {
      dolanlariKapat()
      const sinir = simdi() - gun * 24 * 3600 * 1000
      return ayirtmalar
        .map((a, sira) => ({ a, sira }))
        .filter(({ a }) => a.hastaId === hastaId && a.baslangic.getTime() >= sinir)
        .sort((x, y) => y.a.baslangic - x.a.baslangic || y.sira - x.sira)
        .map(({ a }) => disaVer(a))
    },
    async eczaciEczaneleri(kullaniciId) {
      return eczaneler.filter((e) => eczaciYetkisi(kullaniciId, e.eczaneKodu))
    },
    async eczaciEczaneYetkisiVarMi(kullaniciId, eczaneKodu) {
      return eczaciYetkisi(kullaniciId, eczaneKodu)
    },
    async eczaneFizikselStok(eczaneKodu, barkod) {
      return kaynak.stok(eczaneKodu, barkod)
    },
    async eczaneStokGuncelle(eczaneKodu, barkod, adet) {
      return kaynak.stokGuncelle(eczaneKodu, barkod, adet)
    },
    async eczaneAyirtmalari(kullaniciId) {
      dolanlariKapat()
      return ayirtmalar
        .filter((a) => aktif(a) && eczaciYetkisi(kullaniciId, a.eczaneKodu))
        .sort((x, y) => x.bitis - y.bitis)
        .map((a) => ({
          ...disaVer(a),
          ilacAd: ilaclar.find((i) => i.barkod === a.barkod).ad,
          hastaId: a.hastaId,
          hastaAdSoyad: HASTA_AD[a.hastaId] ?? '',
        }))
    },
    async eczaneAyirtmalariEczane(eczaneKodu) {
      dolanlariKapat()
      return ayirtmalar
        .filter((a) => aktif(a) && a.eczaneKodu === eczaneKodu)
        .sort((x, y) => x.bitis - y.bitis)
        .map((a) => ({
          ...disaVer(a),
          ilacAd: ilaclar.find((i) => i.barkod === a.barkod).ad,
          hastaId: a.hastaId,
          hastaAdSoyad: HASTA_AD[a.hastaId] ?? '',
        }))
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
        const yakin = eczaneler.filter((e) => anahtar(e.il) === anahtar(t.il) && anahtar(e.ilce) === anahtar(t.ilce) && e.enlem != null && e.boylam != null)
        const ort = (alan) => Math.round((yakin.reduce((top, e) => top + e[alan], 0) / yakin.length) * 1e6) / 1e6
        const g = gruplar.get(anah) ?? {
          il: t.il, ilce: t.ilce, ilacId: t.ilacId, ilacAd: ilac.ad, etkenMadde: ilac.etkenMadde, talepSayisi: 0, karsilanmayanSayisi: 0, sonTalepZamani: null,
          ...(yakin.length ? { merkezEnlem: ort('enlem'), merkezBoylam: ort('boylam') } : {}),
        }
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
    async haberVerKaydet({ kullaniciId, ilacId, il, ilce }) {
      const mevcut = haberler.find((h) => h.kullaniciId === kullaniciId && h.ilacId === ilacId && h.durum === 'AKTIF')
      if (mevcut) return { haberVerId: mevcut.haberVerId, durum: 'AKTIF', zatenVar: true }
      haberSayac += 1
      const kayit = { haberVerId: haberSayac, kullaniciId, ilacId, il, ilce: ilce ?? null, durum: 'AKTIF' }
      haberler.push(kayit)
      return { haberVerId: kayit.haberVerId, durum: 'AKTIF', zatenVar: false }
    },
    async haberVerListe(kullaniciId) {
      return haberler
        .filter((h) => h.kullaniciId === kullaniciId)
        .map((h) => {
          const ilac = ilaclar.find((i) => i.ilacId === h.ilacId)
          return { haberVerId: h.haberVerId, durum: h.durum, il: h.il, ilce: h.ilce, barkod: ilac.barkod, ilacAd: ilac.ad }
        })
    },
    async haberVerIptal(haberVerId, kullaniciId) {
      const h = haberler.find((x) => x.haberVerId === haberVerId && x.kullaniciId === kullaniciId && x.durum === 'AKTIF')
      if (!h) return null
      h.durum = 'IPTAL'
      return { haberVerId }
    },
    async haberVerStokGelince({ ilacId, il, ilce, eczaneler }) {
      if (!eczaneler.some((e) => e.adet > 0)) return 0
      let sayi = 0
      for (const h of haberler) {
        if (h.ilacId !== ilacId || h.durum !== 'AKTIF' || anahtar(h.il) !== anahtar(il)) continue
        if (h.ilce && ilce && anahtar(h.ilce) !== anahtar(ilce)) continue
        if (h.ilce && !ilce && !eczaneler.some((e) => e.adet > 0 && anahtar(e.ilce) === anahtar(h.ilce))) continue
        h.durum = 'BILDIRILDI'
        bildirimler.push({ kullaniciId: h.kullaniciId, tur: 'STOK', mesaj: `Takip ettiginiz ilac ${il} bolgesinde stokta gorunuyor.` })
        sayi += 1
      }
      return sayi
    },
    haberler: () => haberler.map((h) => ({ ...h })),
    bildirimler: () => bildirimler.map((b) => ({ ...b })),
  }
}
