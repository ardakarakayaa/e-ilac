// Veri erisiminin TEK noktasi (MSSQL). Is katmani (src/is/radar.js) veriye yalnizca bu arayuzle ulasir;
// testlerde ayni arayuzu saglayan test/sahte-depo.js kullanilir.
//
// Kaynaklar:
//   ilac            -> dbo.Ilac, dbo.EtkenMadde
//   muadil          -> dbo.fn_MuadilIlaclar (kural veritabaninda; kodda tekrarlanmaz)
//   eczane          -> dbo.Eczane (eczaneKodu = IlacRadarRefId)
//   ayirtma         -> dbo.IlacAyirtma; eczaci yetkisi dbo.fn_EczaciEczaneYetkisi, teslimde dbo.sp_IlacStokHareketKaydet
//   talep           -> dbo.IlacTalep, dbo.vw_KarsilanmayanTalepHaritasi
//   stok            -> eczane servisinin verisi (veri/stokKaynagi.js); veritabaninda tutulmaz.
//                      Kullanilabilir stok = eczane stogu - aktif ayirtmalarin adedi.
// Tum sorgular parametrelidir. Baglanti hatalari VERITABANI_YOK olarak doner.
import { randomBytes } from 'node:crypto'
import { RadarHatasi } from '../is/hatalar.js'
import { islemIcinde, sorgu, sql } from './baglanti.js'
import { yerelKaynak } from './stokKaynagi.js'

// Stok kaynagi (yerel veri veya uzak eczane servisleri); acilista index.js ayarlar.
let kaynak = yerelKaynak
export function stokKaynaginiAyarla(yeni) {
  kaynak = yeni
}

// Il/ilce karsilastirmasi: buyuk-kucuk harf ve Turkce karakter farkini yok sayar (Istanbul = İstanbul).
const KARSILASTIRMA = 'Latin1_General_100_CI_AI'
const AKTIF_AYIRTMA = `a.Durum IN ('BEKLIYOR','ONAYLANDI') AND a.BitisZamani >= SYSDATETIME()`
const ISO = (kolon) => `CONVERT(varchar(33), TODATETIMEOFFSET(${kolon}, DATEPART(TZOFFSET, SYSDATETIMEOFFSET())), 127)`
const SORGU_ECZANE = `SELECT IlacRadarRefId AS eczaneKodu, Ad AS ad, Il AS il, Ilce AS ilce, Enlem AS enlem, Boylam AS boylam,
       NobetciMi AS nobetciMi, GuvenSkoru AS guvenSkoru FROM dbo.Eczane`

function eczaneSatiri(s) {
  return {
    eczaneKodu: s.eczaneKodu,
    ad: s.ad,
    il: s.il,
    ilce: s.ilce,
    enlem: s.enlem === null ? null : Number(s.enlem),
    boylam: s.boylam === null ? null : Number(s.boylam),
    nobetciMi: Boolean(s.nobetciMi),
    guvenSkoru: s.guvenSkoru === null ? null : Number(s.guvenSkoru),
  }
}

export async function saglikKontrol() {
  await sorgu('SELECT 1 AS tamam')
  return true
}

// Kimlik ve yetki. Kurallar veritabanindadir (dbo.fn_IlacEklemeYetkisi, dbo.fn_HastaErisimVarMi); servis cagirir.
// kullaniciId: gateway'in dogruladigi JWT'den eklenen X-Kullanici-Id (dbo.Kullanici.KullaniciId).

// Kullanicinin kendi hastasi (dbo.Hasta.KullaniciId); hasta degilse null.
export async function hastaIdBul(kullaniciId) {
  const satirlar = await sorgu(`SELECT HastaId AS hastaId FROM dbo.Hasta WHERE KullaniciId = @kullanici`, {
    kullanici: [sql.Int, kullaniciId],
  })
  return satirlar[0]?.hastaId ?? null
}

// Hastaya ayirtma acabilir/iptal edebilir mi? (hasta, yetkili yakin, ADMIN, recete yazan doktor)
export async function ilacEklemeYetkisiVarMi(hastaId, kullaniciId) {
  try {
    const [s] = await sorgu(`SELECT dbo.fn_AyirtmaYetkisi(@hasta, @kullanici) AS izin`, {
      hasta: [sql.Int, hastaId],
      kullanici: [sql.Int, kullaniciId],
    })
    return Boolean(s.izin)
  } catch {
    const [s] = await sorgu(`SELECT dbo.fn_IlacEklemeYetkisi(@hasta, @kullanici) AS izin`, {
      hasta: [sql.Int, hastaId],
      kullanici: [sql.Int, kullaniciId],
    })
    return Boolean(s.izin)
  }
}

// Hastanin ayirtmasini gorebilir mi? (hasta, herhangi bir yakin, recete yazan doktor, ADMIN)
export async function hastaErisimiVarMi(hastaId, kullaniciId) {
  const [s] = await sorgu(`SELECT dbo.fn_HastaErisimVarMi(@hasta, @kullanici) AS izin`, {
    hasta: [sql.Int, hastaId],
    kullanici: [sql.Int, kullaniciId],
  })
  return Boolean(s.izin)
}

// Recete kalemi: hasta, ilac ve tarihler is katmaninda dogrulanir.
export async function receteKalemBul(receteKalemId) {
  const satirlar = await sorgu(
    `SELECT k.ReceteKalemId AS receteKalemId, r.HastaId AS hastaId, k.IlacId AS ilacId, i.Barkod AS barkod,
            k.AktifMi AS aktifMi, CONVERT(varchar(10), k.BaslangicTarihi, 23) AS baslangicTarihi,
            CONVERT(varchar(10), k.BitisTarihi, 23) AS bitisTarihi
     FROM dbo.ReceteKalem k
     JOIN dbo.Recete r ON r.ReceteId = k.ReceteId
     JOIN dbo.Ilac i ON i.IlacId = k.IlacId
     WHERE k.ReceteKalemId = @id`,
    { id: [sql.Int, receteKalemId] },
  )
  const s = satirlar[0]
  if (!s) return null
  return {
    receteKalemId: Number(s.receteKalemId),
    hastaId: Number(s.hastaId),
    ilacId: Number(s.ilacId),
    barkod: s.barkod,
    aktifMi: Boolean(s.aktifMi),
    baslangicTarihi: s.baslangicTarihi,
    bitisTarihi: s.bitisTarihi,
  }
}

export async function ilacBul(barkod) {
  const adaylar = [barkod]
  if (typeof barkod === 'string' && barkod.length === 14 && barkod.startsWith('0')) adaylar.push(barkod.slice(1))
  if (typeof barkod === 'string' && barkod.length === 12) adaylar.push(`0${barkod}`)
  const satirlar = await sorgu(
    `SELECT TOP (1) i.IlacId AS ilacId, i.Barkod AS barkod, i.Ad AS ad, e.Ad AS etkenMadde
     FROM dbo.Ilac i JOIN dbo.EtkenMadde e ON e.EtkenMaddeId = i.EtkenMaddeId
     WHERE i.Barkod IN (@b0, @b1)
     ORDER BY CASE WHEN i.Barkod = @b0 THEN 0 ELSE 1 END`,
    { b0: [sql.VarChar(14), adaylar[0]], b1: [sql.VarChar(14), adaylar[1] ?? adaylar[0]] },
  )
  return satirlar[0] ?? null
}

// dbo.fn_MuadilIlaclar: ayni etken maddeli, aktif diger ilaclar.
export async function muadilleriBul(ilacId) {
  return sorgu(
    `SELECT m.Barkod AS barkod, m.Ad AS ad, m.Form AS form, m.Doz AS doz, m.Uretici AS uretici
     FROM dbo.fn_MuadilIlaclar(@ilacId) m ORDER BY m.Ad`,
    { ilacId: [sql.Int, ilacId] },
  )
}

export async function eczaneBul(eczaneKodu) {
  const satirlar = await sorgu(`${SORGU_ECZANE} WHERE IlacRadarRefId = @kod`, { kod: [sql.VarChar(40), eczaneKodu] })
  return satirlar[0] ? eczaneSatiri(satirlar[0]) : null
}

export async function eczaneleriListele(il) {
  const satirlar = await sorgu(`${SORGU_ECZANE} WHERE Il = @il COLLATE ${KARSILASTIRMA} ORDER BY Ad`, {
    il: [sql.NVarChar(40), il],
  })
  return satirlar.map(eczaneSatiri)
}

export async function eczaneleriTumunuListele(il) {
  if (il) return eczaneleriListele(il)
  const satirlar = await sorgu(`${SORGU_ECZANE} ORDER BY Il, Ad`)
  return satirlar.map(eczaneSatiri)
}

export async function eczaneKodlari() {
  const satirlar = await sorgu('SELECT IlacRadarRefId AS eczaneKodu FROM dbo.Eczane')
  return satirlar.map((s) => s.eczaneKodu)
}

export async function eczaneEkle({ eczaneKodu, ad, il, ilce, telefon, enlem, boylam, nobetciMi }) {
  const satirlar = await sorgu(
    `INSERT INTO dbo.Eczane (IlacRadarRefId, Ad, Il, Ilce, Enlem, Boylam, Telefon, NobetciMi)
     OUTPUT INSERTED.IlacRadarRefId AS eczaneKodu, INSERTED.Ad AS ad, INSERTED.Il AS il, INSERTED.Ilce AS ilce,
            INSERTED.Enlem AS enlem, INSERTED.Boylam AS boylam, INSERTED.NobetciMi AS nobetciMi, INSERTED.GuvenSkoru AS guvenSkoru
     VALUES (@kod, @ad, @il, @ilce, @enlem, @boylam, @telefon, @nobetci)`,
    {
      kod: [sql.VarChar(40), eczaneKodu],
      ad: [sql.NVarChar(120), ad],
      il: [sql.NVarChar(40), il],
      ilce: [sql.NVarChar(60), ilce],
      enlem: [sql.Decimal(9, 6), enlem],
      boylam: [sql.Decimal(9, 6), boylam],
      telefon: [sql.VarChar(20), telefon],
      nobetci: [sql.Bit, nobetciMi ? 1 : 0],
    },
  )
  return eczaneSatiri(satirlar[0])
}

// Donus: { [barkod]: { [eczaneKodu]: kullanilabilirAdet } }
// Kullanilabilir = eczane stogu - aktif (suresi dolmamis BEKLIYOR/ONAYLANDI) ayirtmalar.
// Stok kaynagina ulasilamayan eczanenin anahtari sonucta yoktur (aramada atlanir).
export async function kullanilabilirStoklar(barkodlar, eczaneKodlari, { il } = {}) {
  const sonuc = {}
  const adaylar = []
  const eczaneStoklari = await kaynak.stoklar(barkodlar, eczaneKodlari, { il })
  for (const barkod of barkodlar) {
    sonuc[barkod] = {}
    for (const kod of eczaneKodlari) {
      const stok = eczaneStoklari[barkod]?.[kod]
      if (stok === undefined) continue
      sonuc[barkod][kod] = stok
      if (stok > 0) adaylar.push([barkod, kod])
    }
  }
  if (adaylar.length === 0) return sonuc
  const bark = [...new Set(adaylar.map(([b]) => b))]
  const kodlar = [...new Set(adaylar.map(([, k]) => k))]
  const par = {}
  bark.forEach((b, i) => (par[`b${i}`] = [sql.VarChar(14), b]))
  kodlar.forEach((k, i) => (par[`k${i}`] = [sql.VarChar(40), k]))
  const satirlar = await sorgu(
    `SELECT i.Barkod AS barkod, e.IlacRadarRefId AS eczaneKodu, SUM(a.Adet) AS ayrilan
     FROM dbo.IlacAyirtma a
     JOIN dbo.Ilac i ON i.IlacId = a.IlacId
     JOIN dbo.Eczane e ON e.EczaneId = a.EczaneId
     WHERE ${AKTIF_AYIRTMA}
       AND i.Barkod IN (${bark.map((_, n) => `@b${n}`).join(',')})
       AND e.IlacRadarRefId IN (${kodlar.map((_, n) => `@k${n}`).join(',')})
     GROUP BY i.Barkod, e.IlacRadarRefId`,
    par,
  )
  for (const s of satirlar) {
    sonuc[s.barkod][s.eczaneKodu] = Math.max(0, sonuc[s.barkod][s.eczaneKodu] - s.ayrilan)
  }
  return sonuc
}

// Suresi dolan ayirtmalari kapatir (zamanlayici yok; ayirtma/durum/iptal akislarinda cagrilir).
async function suresiDolanlariKapat(kaynak) {
  await sorgu(
    `UPDATE dbo.IlacAyirtma SET Durum = 'SURESI_DOLDU'
     WHERE Durum IN ('BEKLIYOR','ONAYLANDI') AND BitisZamani < SYSDATETIME()`,
    {},
    kaynak,
  )
}

const AYIRTMA_SECIM = `SELECT a.AyirtmaKodu AS ayirtmaKodu, a.Durum AS durum, e.IlacRadarRefId AS eczaneKodu, e.Ad AS eczaneAd,
       i.Barkod AS barkod, i.Ad AS ilacAd, a.Adet AS adet, ${ISO('a.BaslangicZamani')} AS baslangicZamani, ${ISO('a.BitisZamani')} AS bitisZamani,
       CASE WHEN a.Durum IN ('BEKLIYOR','ONAYLANDI') AND a.BitisZamani > SYSDATETIME() THEN DATEDIFF(MINUTE, SYSDATETIME(), a.BitisZamani) ELSE 0 END AS kalanDakika
     FROM dbo.IlacAyirtma a
     JOIN dbo.Eczane e ON e.EczaneId = a.EczaneId
     JOIN dbo.Ilac i ON i.IlacId = a.IlacId`

function ayirtmaSatiri(s) {
  return { ...s, adet: Number(s.adet), kalanDakika: Number(s.kalanDakika) }
}

const BENZERSIZLIK_HATASI = new Set([2601, 2627])
const YABANCI_ANAHTAR_HATASI = 547

// Tek transaction: sure dolumu, stok kontrolu (kilitli), ekleme. Stok yetersizse null doner.
// Sure bitisi DB saatiyle hesaplanir (CK_IlacAyirtma_Sure: en fazla 60 dk).
export async function ayirtmaOlustur({ ilacId, barkod, eczaneKodu, adet, hastaId, receteKalemId, sureDakika }) {
  // Eczane stogu transaction'dan ONCE sorulur (uzak cagri kilit tutarken beklemesin); eczane servisine
  // ulasilamazsa ECZANE_ERISILEMEZ firlar ve ayirtma acilmaz.
  const eczaneStok = await kaynak.stok(eczaneKodu, barkod)
  for (let deneme = 0; deneme < 3; deneme += 1) {
    const kod = `AYR-${randomBytes(4).toString('hex').toUpperCase()}`
    try {
      return await islemIcinde(async (tx) => {
        await suresiDolanlariKapat(tx)
        const [{ ayrilan }] = await sorgu(
          `SELECT ISNULL(SUM(a.Adet), 0) AS ayrilan
           FROM dbo.IlacAyirtma a WITH (UPDLOCK, HOLDLOCK)
           JOIN dbo.Eczane e ON e.EczaneId = a.EczaneId
           WHERE e.IlacRadarRefId = @eczane AND a.IlacId = @ilac AND ${AKTIF_AYIRTMA}`,
          { eczane: [sql.VarChar(40), eczaneKodu], ilac: [sql.Int, ilacId] },
          tx,
        )
        if (eczaneStok - ayrilan < adet) return null
        await sorgu(
          `INSERT INTO dbo.IlacAyirtma (AyirtmaKodu, HastaId, IlacId, EczaneId, ReceteKalemId, Adet, BaslangicZamani, BitisZamani, Durum)
           SELECT @kod, @hasta, @ilac, e.EczaneId, @kalem, @adet, SYSDATETIME(), DATEADD(MINUTE, @sure, SYSDATETIME()), 'BEKLIYOR'
           FROM dbo.Eczane e WHERE e.IlacRadarRefId = @eczane`,
          {
            kod: [sql.VarChar(20), kod],
            hasta: [sql.Int, hastaId],
            ilac: [sql.Int, ilacId],
            kalem: [sql.Int, receteKalemId ?? null],
            adet: [sql.Int, adet],
            sure: [sql.Int, sureDakika],
            eczane: [sql.VarChar(40), eczaneKodu],
          },
          tx,
        )
        const [kayit] = await sorgu(`${AYIRTMA_SECIM} WHERE a.AyirtmaKodu = @kod`, { kod: [sql.VarChar(20), kod] }, tx)
        const sonuc = ayirtmaSatiri(kayit)
        if (receteKalemId) sonuc.receteKalemId = receteKalemId
        return sonuc
      })
    } catch (e) {
      if (e?.number === YABANCI_ANAHTAR_HATASI) throw new RadarHatasi('HASTA_BULUNAMADI', `${hastaId} numarali hasta bulunamadi.`)
      if (BENZERSIZLIK_HATASI.has(e?.number)) continue // ayirtma kodu catismasi: yeni kodla tekrar dene
      throw e
    }
  }
  throw new Error('Benzersiz ayirtma kodu uretilemedi.')
}

// Sahiplik hastaId ile denetlenir; baska hastanin veya olmayan ayirtma icin null doner.
export async function ayirtmaGetir(ayirtmaKodu, hastaId) {
  return islemIcinde(async (tx) => {
    await suresiDolanlariKapat(tx)
    const satirlar = await sorgu(
      `${AYIRTMA_SECIM} WHERE a.AyirtmaKodu = @kod AND a.HastaId = @hasta`,
      { kod: [sql.VarChar(20), ayirtmaKodu], hasta: [sql.Int, hastaId] },
      tx,
    )
    return satirlar[0] ? ayirtmaSatiri(satirlar[0]) : null
  })
}

// BEKLIYOR/ONAYLANDI -> IPTAL. Donus: null (yok) | { durum, iptalEdildi: false } | { durum: 'IPTAL', iptalEdildi: true }
export async function ayirtmaIptalEt(ayirtmaKodu, hastaId) {
  return islemIcinde(async (tx) => {
    await suresiDolanlariKapat(tx)
    const satirlar = await sorgu(
      `SELECT Durum AS durum FROM dbo.IlacAyirtma WITH (UPDLOCK, ROWLOCK) WHERE AyirtmaKodu = @kod AND HastaId = @hasta`,
      { kod: [sql.VarChar(20), ayirtmaKodu], hasta: [sql.Int, hastaId] },
      tx,
    )
    if (!satirlar[0]) return null
    if (!['BEKLIYOR', 'ONAYLANDI'].includes(satirlar[0].durum)) return { durum: satirlar[0].durum, iptalEdildi: false }
    await sorgu(`UPDATE dbo.IlacAyirtma SET Durum = 'IPTAL' WHERE AyirtmaKodu = @kod`, { kod: [sql.VarChar(20), ayirtmaKodu] }, tx)
    return { durum: 'IPTAL', iptalEdildi: true }
  })
}

// Eczaci tarafi gecis (onayla / reddet / teslim et). Tek transaction: sure dolumu, kilitli okuma, yetki,
// durum denetimi, yazma. Yetki karari dbo.fn_EczaciEczaneYetkisi(kullanici, ayirtmanin eczanesi)'dedir (pasif kayit yetki vermez).
// Gecis kurallari (oncekiDurumlar, yeniDurum) is katmanindan gelir. Teslimde ayirtma bir recete kalemine bagliysa
// hastanin stok defterine ALIM hareketi dbo.sp_IlacStokHareketKaydet ile yazilir (kural procedure'dedir; procedure
// ayirtmayi TESLIM_EDILDI yapar). Donus:
//   { sonuc: 'YOK' } | { sonuc: 'YETKISIZ' } | { sonuc: 'DURUM', durum } | { sonuc: 'TAMAM', durum, stokHareketiYazildi }
export async function ayirtmaEczaciGecisi({ ayirtmaKodu, kullaniciId, oncekiDurumlar, yeniDurum }) {
  return islemIcinde(async (tx) => {
    await suresiDolanlariKapat(tx)
    const [a] = await sorgu(
      `SELECT a.AyirtmaId AS ayirtmaId, a.EczaneId AS eczaneId, a.Durum AS durum, a.Adet AS adet, a.ReceteKalemId AS receteKalemId,
              e.IlacRadarRefId AS eczaneKodu, i.Barkod AS barkod
       FROM dbo.IlacAyirtma a WITH (UPDLOCK, ROWLOCK)
       JOIN dbo.Eczane e ON e.EczaneId = a.EczaneId
       JOIN dbo.Ilac i ON i.IlacId = a.IlacId
       WHERE a.AyirtmaKodu = @kod`,
      { kod: [sql.VarChar(20), ayirtmaKodu] },
      tx,
    )
    if (!a) return { sonuc: 'YOK' }
    const [yetki] = await sorgu(
      `SELECT dbo.fn_EczaciEczaneYetkisi(@kullanici, @eczane) AS izin`,
      { kullanici: [sql.Int, kullaniciId], eczane: [sql.Int, a.eczaneId] },
      tx,
    )
    if (!yetki.izin) return { sonuc: 'YETKISIZ' }
    if (!oncekiDurumlar.includes(a.durum)) return { sonuc: 'DURUM', durum: a.durum }
    const stokHareketli = yeniDurum === 'TESLIM_EDILDI' && a.receteKalemId !== null
    if (stokHareketli) {
      await sorgu(
        `EXEC dbo.sp_IlacStokHareketKaydet @ReceteKalemId = @kalem, @HareketTipi = 'ALIM', @Miktar = @miktar,
              @EczaneId = @eczane, @AyirtmaId = @ayirtma`,
        {
          kalem: [sql.Int, a.receteKalemId],
          miktar: [sql.Decimal(7, 2), a.adet],
          eczane: [sql.Int, a.eczaneId],
          ayirtma: [sql.Int, a.ayirtmaId],
        },
        tx,
      )
    } else {
      await sorgu(`UPDATE dbo.IlacAyirtma SET Durum = @yeni WHERE AyirtmaId = @ayirtma`, {
        yeni: [sql.VarChar(15), yeniDurum],
        ayirtma: [sql.Int, a.ayirtmaId],
      }, tx)
    }
    const [son] = await sorgu(`SELECT Durum AS durum FROM dbo.IlacAyirtma WHERE AyirtmaId = @ayirtma`, { ayirtma: [sql.Int, a.ayirtmaId] }, tx)
    if (son.durum !== yeniDurum) throw new Error(`Ayirtma durumu ${yeniDurum} olmadi (${son.durum}).`)
    return {
      sonuc: 'TAMAM',
      durum: son.durum,
      stokHareketiYazildi: stokHareketli,
      teslim: yeniDurum === 'TESLIM_EDILDI' ? { eczaneKodu: a.eczaneKodu, barkod: a.barkod, adet: Number(a.adet) } : null,
    }
  }).then(async (sonuc) => {
    if (sonuc.teslim && typeof kaynak.stokDus === 'function') {
      try {
        await kaynak.stokDus(sonuc.teslim.eczaneKodu, sonuc.teslim.barkod, sonuc.teslim.adet)
      } catch {
        // Teslim veritabaninda tamamlandi; eczane stogu bir sonraki sorguda uzlasilabilir.
      }
    }
    const { teslim: _teslim, ...kalan } = sonuc
    return kalan
  })
}

export async function hastaAyirtmalari(hastaId, { gun = 30 } = {}) {
  return islemIcinde(async (tx) => {
    await suresiDolanlariKapat(tx)
    const satirlar = await sorgu(
      `${AYIRTMA_SECIM} WHERE a.HastaId = @hasta AND a.BaslangicZamani >= DATEADD(DAY, -@gun, SYSDATETIME())
       ORDER BY a.BaslangicZamani DESC, a.AyirtmaKodu DESC`,
      { hasta: [sql.Int, hastaId], gun: [sql.Int, gun] },
      tx,
    )
    return satirlar.map(ayirtmaSatiri)
  })
}

// Eczacinin yetkili oldugu eczanelerin acik ayirtmalari (dbo.fn_EczaciEczaneYetkisi = 1), bitisine gore artan.
// Eczacinin aktif calistigi eczaneler. Yetki karari dbo.fn_EczaciEczaneYetkisi'dedir; EczaneCalisan sorgulanmaz.
export async function eczaciEczaneleri(kullaniciId) {
  const satirlar = await sorgu(
    `${SORGU_ECZANE} WHERE dbo.fn_EczaciEczaneYetkisi(@kullanici, EczaneId) = 1 ORDER BY Ad`,
    { kullanici: [sql.Int, kullaniciId] },
  )
  return satirlar.map(eczaneSatiri)
}

export async function eczaciEczaneYetkisiVarMi(kullaniciId, eczaneKodu) {
  const [s] = await sorgu(
    `SELECT dbo.fn_EczaciEczaneYetkisi(@kullanici, e.EczaneId) AS izin
     FROM dbo.Eczane e WHERE e.IlacRadarRefId = @kod`,
    { kullanici: [sql.Int, kullaniciId], kod: [sql.VarChar(40), eczaneKodu] },
  )
  return Boolean(s?.izin)
}

export async function eczaneFizikselStok(eczaneKodu, barkod) {
  return kaynak.stok(eczaneKodu, barkod)
}

export async function eczaneStokGuncelle(eczaneKodu, barkod, adet) {
  if (typeof kaynak.stokGuncelle !== 'function') {
    throw new RadarHatasi('SUNUCU_HATASI', 'Stok guncelleme bu kaynakta yok.')
  }
  return kaynak.stokGuncelle(eczaneKodu, barkod, adet)
}

export async function eczaneAyirtmalari(kullaniciId) {
  const satirlar = await sorgu(
    `SELECT a.AyirtmaKodu AS ayirtmaKodu, a.Durum AS durum, e.IlacRadarRefId AS eczaneKodu, i.Barkod AS barkod, i.Ad AS ilacAd,
            a.Adet AS adet, a.HastaId AS hastaId, h.Ad + N' ' + h.Soyad AS hastaAdSoyad,
            ${ISO('a.BaslangicZamani')} AS baslangicZamani, ${ISO('a.BitisZamani')} AS bitisZamani,
            DATEDIFF(MINUTE, SYSDATETIME(), a.BitisZamani) AS kalanDakika
     FROM dbo.IlacAyirtma a
     JOIN dbo.Eczane e ON e.EczaneId = a.EczaneId
     JOIN dbo.Ilac i ON i.IlacId = a.IlacId
     JOIN dbo.Hasta h ON h.HastaId = a.HastaId
     WHERE ${AKTIF_AYIRTMA} AND dbo.fn_EczaciEczaneYetkisi(@kullanici, a.EczaneId) = 1
     ORDER BY a.BitisZamani, a.AyirtmaKodu`,
    { kullanici: [sql.Int, kullaniciId] },
  )
  return satirlar.map((s) => ({ ...s, adet: Number(s.adet), hastaId: Number(s.hastaId), kalanDakika: Math.max(0, Number(s.kalanDakika)) }))
}

export async function eczaneAyirtmalariEczane(eczaneKodu) {
  const satirlar = await sorgu(
    `SELECT a.AyirtmaKodu AS ayirtmaKodu, a.Durum AS durum, e.IlacRadarRefId AS eczaneKodu, i.Barkod AS barkod, i.Ad AS ilacAd,
            a.Adet AS adet, a.HastaId AS hastaId, h.Ad + N' ' + h.Soyad AS hastaAdSoyad,
            ${ISO('a.BaslangicZamani')} AS baslangicZamani, ${ISO('a.BitisZamani')} AS bitisZamani,
            DATEDIFF(MINUTE, SYSDATETIME(), a.BitisZamani) AS kalanDakika
     FROM dbo.IlacAyirtma a
     JOIN dbo.Eczane e ON e.EczaneId = a.EczaneId
     JOIN dbo.Ilac i ON i.IlacId = a.IlacId
     JOIN dbo.Hasta h ON h.HastaId = a.HastaId
     WHERE ${AKTIF_AYIRTMA} AND e.IlacRadarRefId = @kod
     ORDER BY a.BitisZamani, a.AyirtmaKodu`,
    { kod: [sql.VarChar(40), eczaneKodu] },
  )
  return satirlar.map((s) => ({ ...s, adet: Number(s.adet), hastaId: Number(s.hastaId), kalanDakika: Math.max(0, Number(s.kalanDakika)) }))
}

// Karsilanamayan talep kaydi. Il/ilce, eczane katalogunda eslesiyorsa katalogdaki yazimiyla saklanir
// (Istanbul / İstanbul ayni satirda toplanir); eslesmezse istekteki degerle.
export async function talepKaydet({ ilacId, il, ilce }) {
  await sorgu(
    `INSERT INTO dbo.IlacTalep (IlacId, Il, Ilce, Durum, KaynakServis)
     SELECT @ilac,
            COALESCE((SELECT TOP 1 e.Il FROM dbo.Eczane e WHERE e.Il = @il COLLATE ${KARSILASTIRMA}), @il),
            COALESCE((SELECT TOP 1 e.Ilce FROM dbo.Eczane e
                      WHERE e.Il = @il COLLATE ${KARSILASTIRMA} AND e.Ilce = @ilce COLLATE ${KARSILASTIRMA}), @ilce),
            'KARSILANAMADI', 'ILACRADAR'`,
    { ilac: [sql.Int, ilacId], il: [sql.NVarChar(40), il], ilce: [sql.NVarChar(60), ilce] },
  )
}

// dbo.vw_KarsilanmayanTalepHaritasi: il (ve istege bagli ilce) bazinda; il yoksa tum iller (en fazla 500 satir).
export async function talepHaritasi({ il, ilce }) {
  const kosullar = []
  const par = {}
  if (il) {
    kosullar.push(`v.Il = @il COLLATE ${KARSILASTIRMA}`)
    par.il = [sql.NVarChar(40), il]
  }
  if (ilce) {
    kosullar.push(`v.Ilce = @ilce COLLATE ${KARSILASTIRMA}`)
    par.ilce = [sql.NVarChar(60), ilce]
  }
  // Ilce merkezi: o il/ilcedeki konumlu eczanelerin ortalama enlem/boylami (yeni veri yok, dbo.Eczane'den). Eczane yoksa NULL.
  const satirlar = await sorgu(
    `SELECT TOP (500) v.Il AS il, v.Ilce AS ilce, v.IlacId AS ilacId, v.IlacAd AS ilacAd, v.EtkenMadde AS etkenMadde,
            v.TalepSayisi AS talepSayisi, v.KarsilanmayanSayisi AS karsilanmayanSayisi, ${ISO('v.SonTalepZamani')} AS sonTalepZamani,
            m.MerkezEnlem AS merkezEnlem, m.MerkezBoylam AS merkezBoylam
     FROM dbo.vw_KarsilanmayanTalepHaritasi v
     OUTER APPLY (SELECT AVG(e.Enlem) AS MerkezEnlem, AVG(e.Boylam) AS MerkezBoylam
                  FROM dbo.Eczane e
                  WHERE e.Il = v.Il COLLATE ${KARSILASTIRMA} AND e.Ilce = v.Ilce COLLATE ${KARSILASTIRMA}
                    AND e.Enlem IS NOT NULL AND e.Boylam IS NOT NULL) m
     ${kosullar.length ? `WHERE ${kosullar.join(' AND ')}` : ''}
     ORDER BY v.KarsilanmayanSayisi DESC, v.SonTalepZamani DESC`,
    par,
  )
  return satirlar.map(({ merkezEnlem, merkezBoylam, ...s }) => ({
    ...s,
    talepSayisi: Number(s.talepSayisi),
    karsilanmayanSayisi: Number(s.karsilanmayanSayisi),
    ...(merkezEnlem === null || merkezBoylam === null
      ? {}
      : { merkezEnlem: Math.round(Number(merkezEnlem) * 1e6) / 1e6, merkezBoylam: Math.round(Number(merkezBoylam) * 1e6) / 1e6 }),
  }))
}

export async function haberVerKaydet({ kullaniciId, ilacId, il, ilce }) {
  const mevcut = await sorgu(
    `SELECT HaberVerId AS haberVerId FROM dbo.StokHaberVer
     WHERE KullaniciId = @kullanici AND IlacId = @ilac AND Durum = 'AKTIF'`,
    { kullanici: [sql.Int, kullaniciId], ilac: [sql.Int, ilacId] },
  )
  if (mevcut[0]) return { haberVerId: mevcut[0].haberVerId, durum: 'AKTIF', zatenVar: true }
  const [satir] = await sorgu(
    `INSERT INTO dbo.StokHaberVer (KullaniciId, IlacId, Il, Ilce)
     OUTPUT INSERTED.HaberVerId AS haberVerId
     VALUES (@kullanici, @ilac, @il, @ilce)`,
    {
      kullanici: [sql.Int, kullaniciId],
      ilac: [sql.Int, ilacId],
      il: [sql.NVarChar(40), il],
      ilce: [sql.NVarChar(60), ilce ?? null],
    },
  )
  return { haberVerId: satir.haberVerId, durum: 'AKTIF', zatenVar: false }
}

export async function haberVerListe(kullaniciId) {
  const satirlar = await sorgu(
    `SELECT h.HaberVerId AS haberVerId, h.Durum AS durum, h.Il AS il, h.Ilce AS ilce, i.Barkod AS barkod, i.Ad AS ilacAd
     FROM dbo.StokHaberVer h JOIN dbo.Ilac i ON i.IlacId = h.IlacId
     WHERE h.KullaniciId = @kullanici
     ORDER BY h.OlusturmaZamani DESC`,
    { kullanici: [sql.Int, kullaniciId] },
  )
  return satirlar
}

export async function haberVerIptal(haberVerId, kullaniciId) {
  const satirlar = await sorgu(
    `UPDATE dbo.StokHaberVer SET Durum = 'IPTAL'
     OUTPUT INSERTED.HaberVerId AS haberVerId
     WHERE HaberVerId = @id AND KullaniciId = @kullanici AND Durum = 'AKTIF'`,
    { id: [sql.Int, haberVerId], kullanici: [sql.Int, kullaniciId] },
  )
  return satirlar[0] ?? null
}

export async function haberVerStokGelince({ ilacId, il, ilce, eczaneler }) {
  if (!eczaneler.some((e) => e.adet > 0)) return 0
  const kayitlar = await sorgu(
    `SELECT HaberVerId AS haberVerId, KullaniciId AS kullaniciId, Ilce AS ilce
     FROM dbo.StokHaberVer
     WHERE IlacId = @ilac AND Durum = 'AKTIF' AND Il = @il COLLATE ${KARSILASTIRMA}`,
    { ilac: [sql.Int, ilacId], il: [sql.NVarChar(40), il] },
  )
  let sayi = 0
  for (const k of kayitlar) {
    if (k.ilce && ilce && String(k.ilce).toLocaleLowerCase('tr-TR') !== String(ilce).toLocaleLowerCase('tr-TR')) continue
    if (k.ilce && !ilce) {
      const ilcedeVar = eczaneler.some((e) => e.adet > 0 && String(e.ilce).toLocaleLowerCase('tr-TR') === String(k.ilce).toLocaleLowerCase('tr-TR'))
      if (!ilcedeVar) continue
    }
    await sorgu(
      `INSERT INTO dbo.Bildirim (KullaniciId, Tur, Mesaj)
       VALUES (@kullanici, 'STOK', @mesaj)`,
      { kullanici: [sql.Int, k.kullaniciId], mesaj: [sql.NVarChar(400), `Takip ettiginiz ilac ${il} bolgesinde stokta gorunuyor.`] },
    )
    await sorgu(
      `UPDATE dbo.StokHaberVer SET Durum = 'BILDIRILDI', BildirimZamani = SYSDATETIME() WHERE HaberVerId = @id`,
      { id: [sql.Int, k.haberVerId] },
    )
    sayi += 1
  }
  return sayi
}

