// İlaç tanıma servisinin TEK veri erişim modülü (database/16_yakin_asi_ilac_tanima.sql, bölüm C + dbo.Ilac / dbo.Prospektus).
// Testlerde test/sahte-depo.js kullanılır.
import { sorgu, sql } from './baglanti.js'

const TARIH = (kolon) => `CONVERT(VARCHAR(10), ${kolon}, 23)`

const ILAC_KOLONLARI = `i.IlacId, i.Barkod, i.Ad, e.Ad AS EtkenMadde, COALESCE(i.AtcKodu, e.AtcKodu) AS AtcKodu, i.Form, i.Doz,
       i.Uretici, i.ReceteTuru, i.AktifMi,
       CASE WHEN EXISTS (SELECT 1 FROM dbo.Prospektus p WHERE p.IlacId = i.IlacId) THEN 1 ELSE 0 END AS ProspektusVar,
       CASE WHEN EXISTS (SELECT 1 FROM dbo.ProspektusBelge b WHERE b.IlacId = i.IlacId) THEN 1 ELSE 0 END AS ResmiBelgeVar`

const ilac = (r) =>
  r
    ? {
        ilacId: r.IlacId,
        barkod: r.Barkod,
        ad: r.Ad,
        etkenMadde: r.EtkenMadde,
        atcKodu: r.AtcKodu ?? null,
        form: r.Form,
        doz: r.Doz ?? null,
        uretici: r.Uretici ?? null,
        receteTuru: r.ReceteTuru,
        aktifMi: Boolean(r.AktifMi),
        prospektusVar: Boolean(r.ProspektusVar),
        resmiBelgeVar: Boolean(r.ResmiBelgeVar),
      }
    : null

export async function saglik() {
  await sorgu('SELECT 1 AS Tamam')
  return { veritabani: 'hazir' }
}

// Katalog 13 haneli barkod tutar; karekoddaki GTIN-14 de ayrıca denenir.
export async function barkodla(barkod, gtin) {
  const [r] = await sorgu(
    `SELECT TOP (1) ${ILAC_KOLONLARI}
     FROM dbo.Ilac i JOIN dbo.EtkenMadde e ON e.EtkenMaddeId = i.EtkenMaddeId
     WHERE i.Barkod IN (@b, @g)
     ORDER BY i.AktifMi DESC;`,
    { b: [sql.VarChar(14), barkod], g: [sql.VarChar(14), gtin ?? barkod] },
  )
  return ilac(r)
}

export async function ilacGetir(ilacId) {
  const [r] = await sorgu(
    `SELECT ${ILAC_KOLONLARI}
     FROM dbo.Ilac i JOIN dbo.EtkenMadde e ON e.EtkenMaddeId = i.EtkenMaddeId
     WHERE i.IlacId = @i;`,
    { i: [sql.Int, ilacId] },
  )
  return ilac(r)
}

// "Parol 500 mg" -> 'PAROL%500%' (LIKE özel karakterleri kaçırılır). Dozla bulunamazsa yalnız adla denenir.
export function aramaDeseni(ad, doz) {
  const kac = (s) => s.replace(/[\\%_[]/g, (c) => `\\${c}`)
  const kelimeler = ad.normalize('NFC').match(/[\p{L}\p{N}]+/gu) ?? []
  if (!kelimeler.length) return null
  const dozRakam = (doz ?? ad).match(/\d+(?:[.,]\d+)?/)?.[0]
  const temel = `${kac(kelimeler[0])}%`
  return { dozlu: dozRakam ? `${temel}${kac(dozRakam)}%` : null, dozsuz: temel }
}

export async function adlaAra(ad, doz) {
  const desen = aramaDeseni(ad, doz)
  if (!desen) return []
  for (const p of [desen.dozlu, desen.dozsuz].filter(Boolean)) {
    const satirlar = await sorgu(
      `SELECT TOP (10) ${ILAC_KOLONLARI}
       FROM dbo.Ilac i JOIN dbo.EtkenMadde e ON e.EtkenMaddeId = i.EtkenMaddeId
       WHERE i.AktifMi = 1 AND i.Ad LIKE @p ESCAPE '\\'
       ORDER BY LEN(i.Ad), i.Ad;`,
      { p: [sql.NVarChar(200), p] },
    )
    if (satirlar.length) return satirlar.map(ilac)
  }
  return []
}

export async function prospektusKaynaklari(ilacId) {
  const [belgeler, prospektuslar] = await sorgu(
    `SELECT BelgeTuru, KaynakUrl, ${TARIH('BelgeTarihi')} AS BelgeTarihi, Metin FROM dbo.ProspektusBelge WHERE IlacId = @i;
     SELECT Endikasyon, KullanimSekli, AclikTokluk, YanEtkiler, Uyarilar, Kaynak, ${TARIH('GuncellemeZamani')} AS Guncelleme
     FROM dbo.Prospektus WHERE IlacId = @i;`,
    { i: [sql.Int, ilacId] },
    { tumKayitKumeleri: true },
  )
  const b = belgeler[0]
  const p = prospektuslar[0]
  return {
    belge: b ? { belgeTuru: b.BelgeTuru, kaynakUrl: b.KaynakUrl ?? null, belgeTarihi: b.BelgeTarihi ?? null, metin: b.Metin } : null,
    prospektus: p
      ? {
          endikasyon: p.Endikasyon,
          kullanimSekli: p.KullanimSekli,
          aclikTokluk: p.AclikTokluk,
          yanEtkiler: p.YanEtkiler ?? null,
          uyarilar: p.Uyarilar ?? null,
          kaynak: p.Kaynak,
          guncellemeTarihi: p.Guncelleme,
        }
      : null,
  }
}

export async function ozetGetir(ilacId, sha256, model) {
  const [r] = await sorgu('SELECT OzetJson FROM dbo.ProspektusOzet WHERE IlacId = @i AND KaynakSha256 = @s AND Model = @m;', {
    i: [sql.Int, ilacId],
    s: [sql.Char(64), sha256],
    m: [sql.VarChar(60), model],
  })
  return r ? JSON.parse(r.OzetJson) : null
}

export async function ozetKaydet(ilacId, sha256, model, ozet) {
  try {
    await sorgu(
      `IF NOT EXISTS (SELECT 1 FROM dbo.ProspektusOzet WHERE IlacId = @i AND KaynakSha256 = @s AND Model = @m)
           INSERT INTO dbo.ProspektusOzet (IlacId, KaynakSha256, Model, OzetJson) VALUES (@i, @s, @m, @j);`,
      { i: [sql.Int, ilacId], s: [sql.Char(64), sha256], m: [sql.VarChar(60), model], j: [sql.NVarChar(sql.MAX), JSON.stringify(ozet)] },
    )
  } catch (e) {
    if (e?.number !== 2627 && e?.number !== 2601) throw e // eşzamanlı aynı özet: zaten kayıtlı
  }
}

export async function belgeKaydet({ ilacId, kullaniciId, belgeTuru, kaynakUrl, belgeTarihi, metin, sha256 }) {
  await sorgu(
    `EXEC dbo.sp_ProspektusBelgeKaydet @IlacId = @i, @KullaniciId = @k, @BelgeTuru = @t, @KaynakUrl = @u,
          @BelgeTarihi = @d, @Metin = @metin, @MetinSha256 = @s;`,
    {
      i: [sql.Int, ilacId],
      k: [sql.Int, kullaniciId],
      t: [sql.VarChar(3), belgeTuru],
      u: [sql.NVarChar(400), kaynakUrl],
      d: [sql.VarChar(10), belgeTarihi],
      metin: [sql.NVarChar(sql.MAX), metin],
      s: [sql.Char(64), sha256],
    },
  )
}

export async function tanimaLogla({ kullaniciId, yontem, okunan, ilacId, basarili, korelasyonId }) {
  await sorgu(
    `INSERT INTO dbo.IlacTanimaLog (KullaniciId, Yontem, OkunanDeger, IlacId, Basarili, KorelasyonId)
     VALUES (@k, @y, @o, @i, @b, @c);`,
    {
      k: [sql.Int, kullaniciId],
      y: [sql.VarChar(10), yontem],
      o: [sql.NVarChar(80), okunan],
      i: [sql.Int, ilacId],
      b: [sql.Bit, basarili ? 1 : 0],
      c: [sql.VarChar(64), korelasyonId],
    },
  )
}
