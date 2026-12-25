// Eczane stogu kaynagi. Tasarim karari: stok verisinin sahibi eczane servisidir (docs/ILACRADAR.md);
// merkezi veritabaninda tutulmaz. Iki kaynak vardir, ayni arayuzu saglar:
//   yerelKaynak      data/stoklar.json'dan okur (eczane servisleri calismadan gelistirme ve testler icin).
//   uzakKaynakOlustur kayit defterinden eczane servislerini bulur ve her birine SOAP ile stok sorar (broker).
// Arayuz:
//   stoklar(barkodlar, eczaneKodlari, { il }) -> { [barkod]: { [eczaneKodu]: adet } }
//       Ulasilamayan eczane sonuctan ATLANIR (anahtari yoktur); arama dusmez.
//   stok(eczaneKodu, barkod) -> adet; eczane servisine ulasilamazsa ECZANE_ERISILEMEZ firlatir (ayirtma icin).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { RadarHatasi } from '../is/hatalar.js'
import { gecerliKorelasyonId } from '../ortak/baglam.js'
import { eczaneStokDus, eczaneStokGuncelle, eczaneStokSorgula } from './eczaneIstemci.js'

const dosya = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'data', 'stoklar.json')

function stokDosyasiniOku() {
  const { _aciklama, ...veri } = JSON.parse(fs.readFileSync(dosya, 'utf8'))
  return { aciklama: _aciklama, veri }
}

let { aciklama: stokAciklama, veri: stoklarVerisi } = stokDosyasiniOku()

export function yerelStokYenile() {
  ;({ aciklama: stokAciklama, veri: stoklarVerisi } = stokDosyasiniOku())
}

function yerelStokYaz() {
  if (process.env.RADAR_STOK_KALICI === '0') return
  fs.writeFileSync(dosya, `${JSON.stringify({ _aciklama: stokAciklama, ...stoklarVerisi }, null, 2)}\n`)
}

// Eczanenin kendi bildirdigi (ayirtmalar dusulmemis) stok adedi (yerel veri).
export function eczaneStogu(eczaneKodu, barkod) {
  return stoklarVerisi[eczaneKodu]?.[barkod] ?? 0
}

export const yerelKaynak = {
  async stoklar(barkodlar, eczaneKodlari) {
    const sonuc = {}
    for (const barkod of barkodlar) {
      sonuc[barkod] = {}
      for (const kod of eczaneKodlari) sonuc[barkod][kod] = eczaneStogu(kod, barkod)
    }
    return sonuc
  },
  async stok(eczaneKodu, barkod) {
    return eczaneStogu(eczaneKodu, barkod)
  },
  async stokDus(eczaneKodu, barkod, adet) {
    const mevcut = eczaneStogu(eczaneKodu, barkod)
    const sonraki = Math.max(0, mevcut - adet)
    if (!stoklarVerisi[eczaneKodu]) stoklarVerisi[eczaneKodu] = {}
    stoklarVerisi[eczaneKodu][barkod] = sonraki
    yerelStokYaz()
    return sonraki
  },
  async stokGuncelle(eczaneKodu, barkod, adet) {
    if (!stoklarVerisi[eczaneKodu]) stoklarVerisi[eczaneKodu] = {}
    stoklarVerisi[eczaneKodu][barkod] = adet
    yerelStokYaz()
    return adet
  },
}

const eczaneErisilemez = (mesaj) => new RadarHatasi('ECZANE_ERISILEMEZ', mesaj)

// log: (seviye, alanlar) => void; fetchFn: test icin.
export function uzakKaynakOlustur({ kayitUrl, zamanAsimiMs = 2000, log = () => {}, fetchFn = fetch }) {
  if (!kayitUrl) throw new Error('uzakKaynakOlustur: kayitUrl gerekli.')

  // Kayit defterinden servis kayitlarini ceker. Ulasilamazsa hicbir eczane bulunamaz: arama bos donmesin diye hata verilir.
  async function bul(sorgu) {
    const url = new URL('/bul', kayitUrl)
    for (const [ad, deger] of Object.entries(sorgu)) url.searchParams.set(ad, deger)
    try {
      const korelasyonId = gecerliKorelasyonId()
      const yanit = await fetchFn(url, {
        headers: korelasyonId ? { 'X-Correlation-Id': korelasyonId } : {},
        signal: AbortSignal.timeout(zamanAsimiMs),
      })
      if (!yanit.ok) throw new Error(`HTTP ${yanit.status}`)
      const { eczaneler } = await yanit.json()
      if (!Array.isArray(eczaneler)) throw new Error('beklenmeyen yanit')
      return eczaneler.filter((e) => typeof e?.eczaneKodu === 'string' && typeof e?.adres === 'string')
    } catch (e) {
      log('error', { olay: 'kayit_defterine_ulasilamadi', korelasyonId: gecerliKorelasyonId(), hata: e?.message })
      throw eczaneErisilemez('Eczane servisleri kayit defterinden bulunamadi.')
    }
  }

  const sorgula = (kayit, barkod) =>
    eczaneStokSorgula({ adres: kayit.adres, eczaneKodu: kayit.eczaneKodu, barkod, korelasyonId: gecerliKorelasyonId(), zamanAsimiMs, fetchFn })

  return {
    async stoklar(barkodlar, eczaneKodlari, { il } = {}) {
      const istenen = new Set(eczaneKodlari)
      const kayitlar = il
        ? await bul({ il })
        : (await Promise.all(eczaneKodlari.map((kod) => bul({ eczaneKodu: kod })))).flat()
      const sonuc = Object.fromEntries(barkodlar.map((b) => [b, {}]))
      // Her eczane paralel sorulur; bir eczanenin herhangi bir cagrisi basarisizsa o eczane atlanir.
      await Promise.all(
        kayitlar
          .filter((k) => istenen.has(k.eczaneKodu))
          .map(async (kayit) => {
            const sonuclar = await Promise.allSettled(barkodlar.map((b) => sorgula(kayit, b)))
            const hata = sonuclar.find((s) => s.status === 'rejected')
            if (hata) {
              log('warn', { olay: 'eczane_atlandi', korelasyonId: gecerliKorelasyonId(), eczaneKodu: kayit.eczaneKodu, hata: hata.reason?.message })
              return
            }
            barkodlar.forEach((b, n) => (sonuc[b][kayit.eczaneKodu] = sonuclar[n].value))
          }),
      )
      return sonuc
    },

    async stok(eczaneKodu, barkod) {
      const [kayit] = await bul({ eczaneKodu })
      if (!kayit) {
        log('warn', { olay: 'eczane_kayitli_degil', korelasyonId: gecerliKorelasyonId(), eczaneKodu })
        throw eczaneErisilemez(`${eczaneKodu} kodlu eczane servisine ulasilamadi; ayirtma acilmadi.`)
      }
      try {
        return await sorgula(kayit, barkod)
      } catch (e) {
        log('error', { olay: 'eczane_erisilemez', korelasyonId: gecerliKorelasyonId(), eczaneKodu, hata: e?.message })
        throw eczaneErisilemez(`${eczaneKodu} kodlu eczane servisine ulasilamadi; ayirtma acilmadi.`)
      }
    },

    async stokDus(eczaneKodu, barkod, adet) {
      const [kayit] = await bul({ eczaneKodu })
      if (!kayit) throw eczaneErisilemez(`${eczaneKodu} kodlu eczane servisine ulasilamadi; stok dusulemedi.`)
      try {
        return await eczaneStokDus({
          adres: kayit.adres,
          eczaneKodu,
          barkod,
          adet,
          korelasyonId: gecerliKorelasyonId(),
          zamanAsimiMs,
          fetchFn,
        })
      } catch (e) {
        log('error', { olay: 'eczane_stok_dusulemedi', korelasyonId: gecerliKorelasyonId(), eczaneKodu, hata: e?.message })
        throw eczaneErisilemez(`${eczaneKodu} kodlu eczane stogu dusulemedi.`)
      }
    },

    async stokGuncelle(eczaneKodu, barkod, adet) {
      const [kayit] = await bul({ eczaneKodu })
      if (!kayit) throw eczaneErisilemez(`${eczaneKodu} kodlu eczane servisine ulasilamadi; stok guncellenemedi.`)
      try {
        return await eczaneStokGuncelle({
          adres: kayit.adres,
          eczaneKodu,
          barkod,
          adet,
          korelasyonId: gecerliKorelasyonId(),
          zamanAsimiMs,
          fetchFn,
        })
      } catch (e) {
        log('error', { olay: 'eczane_stok_guncellenemedi', korelasyonId: gecerliKorelasyonId(), eczaneKodu, hata: e?.message })
        throw eczaneErisilemez(`${eczaneKodu} kodlu eczane stogu guncellenemedi.`)
      }
    },
  }
}
