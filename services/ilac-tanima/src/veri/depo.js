// İlaç tanıma servisinin TEK veri erişim modülü (database/16_yakin_asi_ilac_tanima.sql, bölüm C + dbo.Ilac / dbo.Prospektus).
// Testlerde test/sahte-depo.js kullanılır.
import { havuz, sorgu, sql } from './baglanti.js'

const TARIH = (kolon) => `CONVERT(VARCHAR(10), ${kolon}, 23)`
// TİTCK adları ASCII büyük I tutar (AUGMENTIN). Turkish_CI_AS I=ı eşler, i değil;
// "augment" bulunur, "augmentin" bulunmaz. Latin1 I=i=ı=İ kabul eder.
const ARAMA_KARSILASTIRMA = 'Latin1_General_100_CI_AI'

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
       WHERE i.AktifMi = 1 AND i.Ad LIKE @p COLLATE ${ARAMA_KARSILASTIRMA} ESCAPE '\\'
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

export async function sonOzetGetir(ilacId) {
  const [r] = await sorgu(
    'SELECT TOP (1) OzetJson FROM dbo.ProspektusOzet WHERE IlacId = @i ORDER BY OlusturmaZamani DESC, OzetId DESC;',
    { i: [sql.Int, ilacId] },
  )
  return r ? JSON.parse(r.OzetJson) : null
}

export async function prospektusYoksaKaydet(ilacId, kayit) {
  if (!kayit?.endikasyon || !kayit?.kullanimSekli) return false
  await sorgu(
    `IF NOT EXISTS (SELECT 1 FROM dbo.Prospektus WHERE IlacId = @i)
         INSERT INTO dbo.Prospektus (IlacId, Endikasyon, KullanimSekli, AclikTokluk, YanEtkiler, Uyarilar, Kaynak)
         VALUES (@i, @e, @k, @a, @y, @u, @kaynak);`,
    {
      i: [sql.Int, ilacId],
      e: [sql.NVarChar(1000), kayit.endikasyon],
      k: [sql.NVarChar(1000), kayit.kullanimSekli],
      a: [sql.VarChar(16), kayit.aclikTokluk || 'BELIRTILMEMIS'],
      y: [sql.NVarChar(1000), kayit.yanEtkiler],
      u: [sql.NVarChar(1000), kayit.uyarilar],
      kaynak: [sql.NVarChar(200), kayit.kaynak || 'Üretilmiş özet'],
    },
  )
  return true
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
      u: [sql.NVarChar(500), kaynakUrl],
      d: [sql.VarChar(10), belgeTarihi],
      metin: [sql.NVarChar(sql.MAX), metin],
      s: [sql.Char(64), sha256],
    },
  )
}

// Sistem, ilk özet isteğinde TİTCK KT metnini yazar. ADMIN yüklemesinin üzerine yazılmaz.
export async function belgeSistemKaydet({ ilacId, belgeTuru, kaynakUrl, belgeTarihi, metin, sha256 }) {
  await sorgu(
    `IF NOT EXISTS (SELECT 1 FROM dbo.ProspektusBelge WHERE IlacId = @i)
         INSERT INTO dbo.ProspektusBelge (IlacId, BelgeTuru, KaynakUrl, BelgeTarihi, Metin, MetinSha256, YukleyenKullaniciId)
         VALUES (@i, @t, @u, @d, @metin, @s, NULL);`,
    {
      i: [sql.Int, ilacId],
      t: [sql.VarChar(3), belgeTuru],
      u: [sql.NVarChar(500), kaynakUrl],
      d: [sql.VarChar(10), belgeTarihi],
      metin: [sql.NVarChar(sql.MAX), metin],
      s: [sql.Char(64), sha256],
    },
  )
}

export async function belgeUrlIle(kaynakUrl) {
  if (!kaynakUrl) return null
  const [r] = await sorgu(
    `SELECT TOP (1) BelgeTuru, KaynakUrl, ${TARIH('BelgeTarihi')} AS BelgeTarihi, Metin
     FROM dbo.ProspektusBelge WHERE KaynakUrl = @u;`,
    { u: [sql.NVarChar(500), kaynakUrl] },
  )
  return r ? { belgeTuru: r.BelgeTuru, kaynakUrl: r.KaynakUrl, belgeTarihi: r.BelgeTarihi ?? null, metin: r.Metin } : null
}

export async function kubktIndeksDurum() {
  const [r] = await sorgu(
    `SELECT COUNT(*) AS Adet,
            DATEDIFF(MILLISECOND, MAX(GuncellemeZamani), SYSDATETIME()) AS YasMs
     FROM dbo.KubKtKaynak;`,
  )
  return { adet: Number(r?.Adet ?? 0), yasMs: r?.YasMs == null ? null : Number(r.YasMs) }
}

export async function kubktAdaylar(marka) {
  if (!marka) return []
  const satirlar = await sorgu(
    `SELECT TOP (80) KaynakId, Ad, Firma, KubUrl, KtUrl,
            ${TARIH('KubTarihi')} AS KubTarihi, ${TARIH('KtTarihi')} AS KtTarihi
     FROM dbo.KubKtKaynak
     WHERE AdAnahtar LIKE @m
     ORDER BY Ad;`,
    { m: [sql.NVarChar(420), `%${marka}%`] },
  )
  return satirlar.map((r) => ({
    kaynakId: r.KaynakId,
    ad: r.Ad,
    firma: r.Firma ?? null,
    kubUrl: r.KubUrl ?? null,
    ktUrl: r.KtUrl ?? null,
    kubTarihi: r.KubTarihi ?? null,
    ktTarihi: r.KtTarihi ?? null,
  }))
}

export async function kubktEslesmeKaydet(ilacId, kaynakId, skor) {
  await sorgu(
    `MERGE dbo.KubKtEslesme AS h
     USING (SELECT @i AS IlacId) AS k ON h.IlacId = k.IlacId
     WHEN MATCHED THEN UPDATE SET KaynakId = @k, Skor = @s, EslesmeZamani = SYSDATETIME()
     WHEN NOT MATCHED THEN INSERT (IlacId, KaynakId, Skor) VALUES (@i, @k, @s);`,
    { i: [sql.Int, ilacId], k: [sql.Int, kaynakId], s: [sql.Decimal(5, 4), skor] },
  )
}

export async function kubktIndeksYaz(kayitlar) {
  // Uygulama login'inde DELETE yoktur; indeks anahtar üzerinden güncellenir.
  for (let i = 0; i < kayitlar.length; i += 40) {
    const dilim = kayitlar.slice(i, i + 40)
    const istek = (await havuz()).request()
    const degerler = dilim.map((k, n) => {
      istek.input(`a${n}`, sql.Char(64), k.kaynakAnahtar)
      istek.input(`b${n}`, sql.NVarChar(400), k.ad)
      istek.input(`c${n}`, sql.NVarChar(400), k.adAnahtar)
      istek.input(`d${n}`, sql.NVarChar(200), k.etkenMadde)
      istek.input(`e${n}`, sql.NVarChar(250), k.firma)
      istek.input(`f${n}`, sql.VarChar(10), k.kubTarihi)
      istek.input(`g${n}`, sql.VarChar(10), k.ktTarihi)
      istek.input(`h${n}`, sql.NVarChar(500), k.kubUrl)
      istek.input(`i${n}`, sql.NVarChar(500), k.ktUrl)
      return `(@a${n}, @b${n}, @c${n}, @d${n}, @e${n}, @f${n}, @g${n}, @h${n}, @i${n})`
    })
    await istek.query(
      `MERGE dbo.KubKtKaynak AS h
       USING (VALUES ${degerler.join(',')}) AS k (KaynakAnahtar, Ad, AdAnahtar, EtkenMadde, Firma, KubTarihi, KtTarihi, KubUrl, KtUrl)
       ON h.KaynakAnahtar = k.KaynakAnahtar
       WHEN MATCHED THEN UPDATE SET Ad = k.Ad, AdAnahtar = k.AdAnahtar, EtkenMadde = k.EtkenMadde, Firma = k.Firma,
            KubTarihi = k.KubTarihi, KtTarihi = k.KtTarihi, KubUrl = k.KubUrl, KtUrl = k.KtUrl, GuncellemeZamani = SYSDATETIME()
       WHEN NOT MATCHED THEN INSERT (KaynakAnahtar, Ad, AdAnahtar, EtkenMadde, Firma, KubTarihi, KtTarihi, KubUrl, KtUrl)
            VALUES (k.KaynakAnahtar, k.Ad, k.AdAnahtar, k.EtkenMadde, k.Firma, k.KubTarihi, k.KtTarihi, k.KubUrl, k.KtUrl);`,
    )
  }
}

export async function kubktIndeksLogla({ kayitSayisi, baslama, basarili, hata }) {
  await sorgu(
    `INSERT INTO dbo.KubKtIndeksLog (KayitSayisi, BaslamaZamani, Basarili, Hata)
     VALUES (@n, @z, @b, @h);`,
    {
      n: [sql.Int, kayitSayisi],
      z: [sql.DateTime2, baslama],
      b: [sql.Bit, basarili ? 1 : 0],
      h: [sql.NVarChar(400), hata],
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
