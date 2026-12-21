// Doz servisinin TEK veri erişim modülü. İş kuralları SQL'dedir (SP/UDF/View); burada yalnız parametreli
// çağrı ve satır -> nesne dönüşümü yapılır. Zamanlar SQL'de metne çevrilir (CONVERT ..., 126) ki sürücünün
// UTC dönüşümü saat kaydırmasın. Testlerde bunun yerine test/sahte-depo.js kullanılır.
import { sorgu, sql } from './baglanti.js'

const ZAMAN = (kolon) => `CONVERT(VARCHAR(19), ${kolon}, 126)`

function dozSatiri(r) {
  return {
    dozId: String(r.DozId),
    ilacAd: r.IlacAd,
    dozMiktari: Number(r.DozMiktari),
    aclikTokluk: r.AclikTokluk ?? '',
    orijinalZaman: r.OrijinalZaman ?? '',
    planlananZaman: r.PlanlananZaman ?? '',
    gerceklesenZaman: r.GerceklesenZaman ?? '',
    durum: r.Durum,
    kaydirmaDakika: r.KaydirmaDakika ?? 0,
    uyariSayisi: r.UyariSayisi ?? 0,
    gecikmeDakika: r.GecikmeDakika ?? 0,
  }
}

export async function saglik() {
  await sorgu('SELECT 1 AS Tamam')
  return { veritabani: 'hazir' }
}

// zaman: "YYYY-MM-DDTHH:mm:ss" (yerel) veya null (şimdi). Gelecekteki zaman (5 dk payla) reddedilir.
// toleransDakika: bu süreden geç alınan doz GEC_ALINDI olur (DOZ_TOLERANS_DK; uyarı turuyla aynı değer).
export async function dozAlindi({ dozId, kullaniciId, zaman, toleransDakika = 30 }) {
  const [r] = await sorgu(
    `SET NOCOUNT ON;
     DECLARE @Alim DATETIME2(0) = CASE WHEN @zaman IS NULL THEN NULL ELSE CONVERT(DATETIME2(0), @zaman, 126) END;
     IF @Alim > DATEADD(MINUTE, 5, SYSDATETIME()) THROW 50056, N'Alım zamanı gelecekte olamaz.', 1;
     DECLARE @Durum VARCHAR(12), @Kaydirilan INT, @Mesaj NVARCHAR(400);
     EXEC dbo.sp_DozAlimKaydet @DozId = @dozId, @IsaretleyenKullaniciId = @kullaniciId, @AlimZamani = @Alim,
          @ToleransDakika = @tolerans, @Durum = @Durum OUTPUT, @KaydirilanDozSayisi = @Kaydirilan OUTPUT, @Mesaj = @Mesaj OUTPUT;
     SELECT @Durum AS Durum, @Kaydirilan AS Kaydirilan, @Mesaj AS Mesaj;`,
    {
      dozId: [sql.BigInt, dozId],
      kullaniciId: [sql.Int, kullaniciId],
      zaman: [sql.VarChar(19), zaman],
      tolerans: [sql.Int, toleransDakika],
    },
  )
  return { durum: r?.Durum ?? '', kaydirilan: r?.Kaydirilan ?? 0, mesaj: r?.Mesaj ?? '' }
}

export async function dozErtele({ dozId, kullaniciId, dakika }) {
  const [r] = await sorgu(
    `SET NOCOUNT ON;
     DECLARE @Yeni DATETIME2(0), @Mesaj NVARCHAR(400);
     EXEC dbo.sp_DozErtele @DozId = @dozId, @KullaniciId = @kullaniciId, @Dakika = @dakika,
          @YeniZaman = @Yeni OUTPUT, @Mesaj = @Mesaj OUTPUT;
     SELECT ${ZAMAN('@Yeni')} AS YeniZaman, @Mesaj AS Mesaj;`,
    {
      dozId: [sql.BigInt, dozId],
      kullaniciId: [sql.Int, kullaniciId],
      dakika: [sql.Int, dakika],
    },
  )
  return { yeniZaman: r?.YeniZaman ?? '', mesaj: r?.Mesaj ?? '' }
}

// Hasta verisine erişim (dbo.fn_HastaErisimVarMi) ve hastanın varlığı.
export async function hastaErisimi(hastaId, kullaniciId) {
  const [r] = await sorgu(
    `SELECT dbo.fn_HastaErisimVarMi(@hastaId, @kullaniciId) AS Erisim,
            CASE WHEN EXISTS (SELECT 1 FROM dbo.Hasta WHERE HastaId = @hastaId) THEN 1 ELSE 0 END AS HastaVar;`,
    { hastaId: [sql.Int, hastaId], kullaniciId: [sql.Int, kullaniciId] },
  )
  return { erisim: Boolean(r?.Erisim), hastaVar: Boolean(r?.HastaVar) }
}

export async function bugunkuDozlar(hastaId) {
  const satirlar = await sorgu(
    `SELECT v.DozId, v.IlacAd, v.DozMiktari, v.AclikTokluk,
            ${ZAMAN('v.OrijinalZaman')} AS OrijinalZaman, ${ZAMAN('v.PlanlananZaman')} AS PlanlananZaman,
            ${ZAMAN('v.GerceklesenZaman')} AS GerceklesenZaman,
            v.Durum, v.KaydirmaDakika, v.UyariSayisi, v.GecikmeDakika
     FROM dbo.vw_BugunkuDozlar v
     WHERE v.HastaId = @hastaId
     ORDER BY v.PlanlananZaman, v.DozId;`,
    { hastaId: [sql.Int, hastaId] },
  )
  return satirlar.map(dozSatiri)
}

export async function dozGecmisi(hastaId, gun) {
  const satirlar = await sorgu(
    `SELECT g.DozId, g.IlacAd, g.DozMiktari, CAST(NULL AS VARCHAR(10)) AS AclikTokluk,
            ${ZAMAN('g.OrijinalZaman')} AS OrijinalZaman, ${ZAMAN('g.PlanlananZaman')} AS PlanlananZaman,
            ${ZAMAN('g.GerceklesenZaman')} AS GerceklesenZaman,
            g.Durum, g.KaydirmaDakika, g.UyariSayisi, 0 AS GecikmeDakika
     FROM dbo.fn_HastaDozGecmisi(@hastaId, @gun) g
     ORDER BY g.OrijinalZaman DESC, g.DozId DESC;`,
    { hastaId: [sql.Int, hastaId], gun: [sql.Int, gun] },
  )
  return satirlar.map(dozSatiri)
}

// Zamanlayıcı turu: önce zamanı gelen dozlara hatırlatma, sonra tolerans aşanlara tekrarlayan uyarı / KACIRILDI.
export async function uyariTuru({ onceDakika, toleransDakika, uyariAraligiDakika, maxUyari }) {
  const [r] = await sorgu(
    `SET NOCOUNT ON;
     DECLARE @H INT, @U INT, @K INT;
     EXEC dbo.sp_DozHatirlatmalariUret @OnceDakika = @once, @ToleransDakika = @tolerans, @HatirlatmaSayisi = @H OUTPUT;
     EXEC dbo.sp_KacirilanDozlariIsle @ToleransDakika = @tolerans, @UyariAraligiDk = @aralik, @MaxUyari = @maxUyari,
          @UyariSayisi = @U OUTPUT, @KacirilanSayisi = @K OUTPUT;
     SELECT ISNULL(@H, 0) AS Hatirlatma, ISNULL(@U, 0) AS Uyari, ISNULL(@K, 0) AS Kacirilan;`,
    {
      once: [sql.Int, onceDakika],
      tolerans: [sql.Int, toleransDakika],
      aralik: [sql.Int, uyariAraligiDakika],
      maxUyari: [sql.TinyInt, maxUyari],
    },
  )
  return { hatirlatma: r?.Hatirlatma ?? 0, uyari: r?.Uyari ?? 0, kacirilan: r?.Kacirilan ?? 0 }
}
