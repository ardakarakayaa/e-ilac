// Takip servisinin TEK veri erişim modülü. İş kuralları SQL'dedir (database/11_doz_rapor_takip.sql);
// burada parametreli çağrı ve satır -> nesne dönüşümü yapılır. Tarihler SQL'de metne çevrilir
// (CONVERT ..., 23 / 126) ki sürücünün UTC dönüşümü günü kaydırmasın. Testlerde test/sahte-depo.js kullanılır.
import { sorgu, sql } from './baglanti.js'

const TARIH = (kolon) => `CONVERT(VARCHAR(10), ${kolon}, 23)`
const ZAMAN = (kolon) => `CONVERT(VARCHAR(19), ${kolon}, 126)`

export async function saglik() {
  await sorgu('SELECT 1 AS Tamam')
  return { veritabani: 'hazir' }
}

export async function hastaErisimi(hastaId, kullaniciId) {
  const [r] = await sorgu(
    `SELECT dbo.fn_HastaErisimVarMi(@hastaId, @kullaniciId) AS Erisim,
            CASE WHEN EXISTS (SELECT 1 FROM dbo.Hasta WHERE HastaId = @hastaId) THEN 1 ELSE 0 END AS HastaVar;`,
    { hastaId: [sql.Int, hastaId], kullaniciId: [sql.Int, kullaniciId] },
  )
  return { erisim: Boolean(r?.Erisim), hastaVar: Boolean(r?.HastaVar) }
}

// dbo.fn_RaporluIlacTakip satırları (ilaç bazında; reçeteye göre iş katmanında gruplanır).
// bugun ayrı sorgudan gelir: raporlu ilacı olmayan hastada da dolu döner.
export async function raporluIlaclar(hastaId) {
  const [[gun], satirlar] = await sorgu(
    `SELECT CONVERT(VARCHAR(10), CAST(SYSDATETIME() AS DATE), 23) AS Bugun;
     SELECT t.ReceteId, t.ReceteNo, t.DoktorId, t.DoktorAdSoyad, t.Brans, t.Kurum,
            ${TARIH('t.RaporBaslangic')} AS RaporBaslangic, ${TARIH('t.RaporBitis')} AS RaporBitis,
            ${TARIH('t.KontrolTarihi')} AS KontrolTarihi,
            t.RaporKalanGun, t.KontrolKalanGun, t.RaporDurumu, t.KontrolDurumu,
            t.ReceteKalemId, t.IlacId, t.Barkod, t.IlacAd, t.Form, t.DozMiktari, t.GunlukDozSayisi,
            t.ToplamAdet, t.KalanAdet, t.KritikStokAdet, ${TARIH('t.TedaviBitis')} AS TedaviBitis, t.KalemAktifMi,
            t.YeterlilikGun, ${TARIH('t.TahminiBitisTarihi')} AS TahminiBitisTarihi, t.StokDurumu
     FROM dbo.fn_RaporluIlacTakip(@hastaId, NULL) t
     ORDER BY t.RaporBitis, t.ReceteId, t.IlacAd;`,
    { hastaId: [sql.Int, hastaId] },
    { tumKayitKumeleri: true },
  )
  const ilaclar = satirlar.map((r) => ({
    receteId: r.ReceteId,
    receteNo: r.ReceteNo,
    doktorId: r.DoktorId,
    doktorAdSoyad: r.DoktorAdSoyad,
    brans: r.Brans,
    kurum: r.Kurum,
    raporBaslangic: r.RaporBaslangic,
    raporBitis: r.RaporBitis,
    kontrolTarihi: r.KontrolTarihi,
    raporKalanGun: r.RaporKalanGun,
    kontrolKalanGun: r.KontrolKalanGun,
    raporDurumu: r.RaporDurumu,
    kontrolDurumu: r.KontrolDurumu,
    receteKalemId: r.ReceteKalemId,
    ilacId: r.IlacId,
    barkod: r.Barkod,
    ilacAd: r.IlacAd,
    form: r.Form,
    dozMiktari: Number(r.DozMiktari),
    gunlukDozSayisi: r.GunlukDozSayisi,
    toplamAdet: r.ToplamAdet,
    kalanAdet: Number(r.KalanAdet),
    kritikStokAdet: r.KritikStokAdet,
    tedaviBitis: r.TedaviBitis,
    aktifMi: Boolean(r.KalemAktifMi),
    yeterlilikGun: r.YeterlilikGun,
    tahminiBitisTarihi: r.TahminiBitisTarihi,
    stokDurumu: r.StokDurumu,
  }))
  return { bugun: gun?.Bugun ?? null, satirlar: ilaclar }
}

export async function doktorHastalari(kullaniciId) {
  const satirlar = await sorgu(
    `SELECT d.ReceteId, d.ReceteNo, d.HastaId, d.HastaAdSoyad, d.Yas,
            ${TARIH('d.RaporBaslangic')} AS RaporBaslangic, ${TARIH('d.RaporBitis')} AS RaporBitis,
            ${TARIH('d.KontrolTarihi')} AS KontrolTarihi, d.RaporKalanGun, d.KontrolKalanGun,
            d.KritikStokIlacSayisi, d.UyumYuzdesi30Gun
     FROM dbo.fn_DoktorRaporluHastalar(@kullaniciId, NULL) d
     ORDER BY CASE WHEN d.KritikStokIlacSayisi > 0 THEN 0 ELSE 1 END, d.RaporKalanGun, CASE WHEN d.KontrolKalanGun IS NULL THEN 1 ELSE 0 END, d.KontrolKalanGun, d.HastaAdSoyad;`,
    { kullaniciId: [sql.Int, kullaniciId] },
  )
  return satirlar.map((r) => ({
    receteId: r.ReceteId,
    receteNo: r.ReceteNo,
    hastaId: r.HastaId,
    hastaAdSoyad: r.HastaAdSoyad,
    yas: r.Yas,
    raporBaslangic: r.RaporBaslangic,
    raporBitis: r.RaporBitis,
    kontrolTarihi: r.KontrolTarihi,
    raporKalanGun: r.RaporKalanGun,
    kontrolKalanGun: r.KontrolKalanGun,
    kritikStokIlacSayisi: r.KritikStokIlacSayisi,
    uyumYuzdesi30Gun: r.UyumYuzdesi30Gun === null ? null : Number(r.UyumYuzdesi30Gun),
  }))
}

// tarih: "YYYY-MM-DD"
export async function kontrolGuncelle({ receteId, kullaniciId, kontrolTarihi }) {
  const [r] = await sorgu(
    `SET NOCOUNT ON;
     DECLARE @Tarih DATE = CONVERT(DATE, @kontrol, 23);
     EXEC dbo.sp_ReceteKontrolGuncelle @ReceteId = @receteId, @KullaniciId = @kullaniciId, @KontrolTarihi = @Tarih;
     SELECT ReceteId, ${TARIH('KontrolTarihi')} AS KontrolTarihi FROM dbo.Recete WHERE ReceteId = @receteId;`,
    { receteId: [sql.Int, receteId], kullaniciId: [sql.Int, kullaniciId], kontrol: [sql.VarChar(10), kontrolTarihi] },
  )
  return { receteId: r.ReceteId, kontrolTarihi: r.KontrolTarihi }
}

export async function raporUzat({ receteId, kullaniciId, yeniBitis, kontrolTarihi }) {
  const [r] = await sorgu(
    `SET NOCOUNT ON;
     DECLARE @Bitis DATE = CONVERT(DATE, @yeniBitis, 23);
     DECLARE @KontrolTarih DATE = CASE WHEN @kontrol IS NULL THEN NULL ELSE CONVERT(DATE, @kontrol, 23) END;
     DECLARE @Eklenen INT;
     EXEC dbo.sp_RaporUzat @ReceteId = @receteId, @KullaniciId = @kullaniciId, @YeniBitis = @Bitis,
          @KontrolTarihi = @KontrolTarih, @EklenenDozSayisi = @Eklenen OUTPUT;
     SELECT ReceteId, ${TARIH('RaporBitis')} AS RaporBitis, ${TARIH('KontrolTarihi')} AS KontrolTarihi, @Eklenen AS Eklenen
     FROM dbo.Recete WHERE ReceteId = @receteId;`,
    {
      receteId: [sql.Int, receteId],
      kullaniciId: [sql.Int, kullaniciId],
      yeniBitis: [sql.VarChar(10), yeniBitis],
      kontrol: [sql.VarChar(10), kontrolTarihi ?? null],
    },
  )
  return { receteId: r.ReceteId, raporBitis: r.RaporBitis, kontrolTarihi: r.KontrolTarihi, eklenenDozSayisi: r.Eklenen ?? 0 }
}

export async function bildirimler({ kullaniciId, yalnizOkunmamis, limit }) {
  const satirlar = await sorgu(
    `SELECT TOP (@limit) b.BildirimId, b.Tur, b.Mesaj, b.OkunduMu, b.DozId, ${ZAMAN('b.OlusturmaZamani')} AS OlusturmaZamani
     FROM dbo.Bildirim b
     WHERE b.KullaniciId = @kullaniciId AND (@yalnizOkunmamis = 0 OR b.OkunduMu = 0)
     ORDER BY b.OkunduMu, b.OlusturmaZamani DESC, b.BildirimId DESC;
     SELECT COUNT(*) AS Okunmamis FROM dbo.Bildirim WHERE KullaniciId = @kullaniciId AND OkunduMu = 0;`,
    {
      kullaniciId: [sql.Int, kullaniciId],
      yalnizOkunmamis: [sql.Bit, yalnizOkunmamis ? 1 : 0],
      limit: [sql.Int, limit],
    },
    { tumKayitKumeleri: true },
  )
  const [liste, [sayac]] = satirlar
  return {
    bildirimler: liste.map((r) => ({
      bildirimId: String(r.BildirimId),
      tur: r.Tur,
      mesaj: r.Mesaj,
      okunduMu: Boolean(r.OkunduMu),
      dozId: r.DozId === null ? null : String(r.DozId),
      olusturmaZamani: r.OlusturmaZamani,
    })),
    okunmamisSayisi: sayac?.Okunmamis ?? 0,
  }
}

// bildirimId null ise kullanıcının tüm okunmamışları. Dönüş: güncellenen satır sayısı.
export async function okunduIsaretle({ kullaniciId, bildirimId }) {
  const [r] = await sorgu(
    `SET NOCOUNT ON;
     UPDATE dbo.Bildirim SET OkunduMu = 1
     WHERE KullaniciId = @kullaniciId AND OkunduMu = 0 AND (@bildirimId IS NULL OR BildirimId = @bildirimId);
     SELECT @@ROWCOUNT AS Guncellenen,
            CASE WHEN @bildirimId IS NULL OR EXISTS (SELECT 1 FROM dbo.Bildirim WHERE BildirimId = @bildirimId AND KullaniciId = @kullaniciId)
                 THEN 1 ELSE 0 END AS Var;`,
    { kullaniciId: [sql.Int, kullaniciId], bildirimId: [sql.BigInt, bildirimId ?? null] },
  )
  return { guncellenen: r?.Guncellenen ?? 0, var: Boolean(r?.Var) }
}

export async function bildirimUret() {
  const [r] = await sorgu(
    `SET NOCOUNT ON;
     DECLARE @n INT;
     EXEC dbo.sp_RaporKontrolBildirimleriUret @BildirimSayisi = @n OUTPUT;
     SELECT ISNULL(@n, 0) AS BildirimSayisi;`,
  )
  return { bildirimSayisi: r?.BildirimSayisi ?? 0 }
}

/* ---------- Vital ölçümler (database/19_vital_kpi.sql) ---------- */

const sayi = (d) => (d === null || d === undefined ? null : Number(d))

// tur: VitalTur.Kod veya null (tümü). Dönüş: { turGecerli, ozet, olcumler } (olcumler eskiden yeniye).
export async function vitaller({ hastaId, gun, tur }) {
  const [[kontrol], ozet, olcumler] = await sorgu(
    `SELECT CASE WHEN @tur IS NULL OR EXISTS (SELECT 1 FROM dbo.VitalTur WHERE Kod = @tur) THEN 1 ELSE 0 END AS TurGecerli;
     SELECT z.Kod, z.Ad, z.Birim, z.KritikAlt, z.KritikUst, z.OlcumSayisi, z.KritikSayisi, z.Ortalama, z.EnDusuk, z.EnYuksek,
            z.SonDeger, ${ZAMAN('z.SonOlcumZamani')} AS SonOlcumZamani, z.SonDurum, z.Degisim
     FROM dbo.fn_HastaVitalOzet(@hastaId, @gun) z
     WHERE @tur IS NULL OR z.Kod = @tur
     ORDER BY z.VitalTurId;
     SELECT o.OlcumId, t.Kod, o.Deger, dbo.fn_VitalDurum(o.VitalTurId, o.Deger) AS Durum,
            ${ZAMAN('o.OlcumZamani')} AS OlcumZamani, o.Kaynak, o.Notlar
     FROM dbo.VitalOlcum o
     JOIN dbo.VitalTur t ON t.VitalTurId = o.VitalTurId
     WHERE o.HastaId = @hastaId AND o.OlcumZamani >= DATEADD(DAY, -@gun, SYSDATETIME())
       AND (@tur IS NULL OR t.Kod = @tur)
     ORDER BY o.OlcumZamani, o.OlcumId;`,
    { hastaId: [sql.Int, hastaId], gun: [sql.Int, gun], tur: [sql.VarChar(20), tur ?? null] },
    { tumKayitKumeleri: true },
  )
  return {
    turGecerli: Boolean(kontrol?.TurGecerli),
    ozet: ozet.map((r) => ({
      kod: r.Kod,
      ad: r.Ad,
      birim: r.Birim,
      kritikAlt: sayi(r.KritikAlt),
      kritikUst: sayi(r.KritikUst),
      olcumSayisi: r.OlcumSayisi,
      kritikSayisi: r.KritikSayisi,
      ortalama: sayi(r.Ortalama),
      enDusuk: sayi(r.EnDusuk),
      enYuksek: sayi(r.EnYuksek),
      sonDeger: sayi(r.SonDeger),
      sonOlcumZamani: r.SonOlcumZamani,
      sonDurum: r.SonDurum,
      degisim: sayi(r.Degisim),
    })),
    olcumler: olcumler.map((r) => ({
      olcumId: String(r.OlcumId),
      kod: r.Kod,
      deger: sayi(r.Deger),
      durum: r.Durum,
      olcumZamani: r.OlcumZamani,
      kaynak: r.Kaynak,
      notlar: r.Notlar ?? null,
    })),
  }
}

// zaman: "YYYY-MM-DDTHH:mm:ss" (yerel) veya null (şimdi).
export async function vitalKaydet({ hastaId, kullaniciId, tur, deger, zaman, kaynak, notlar }) {
  const [r] = await sorgu(
    `SET NOCOUNT ON;
     DECLARE @OlcumAni DATETIME2(0) = CASE WHEN @zaman IS NULL THEN NULL ELSE CONVERT(DATETIME2(0), @zaman, 126) END;
     DECLARE @Id BIGINT, @Durum VARCHAR(10), @Bildirim INT;
     EXEC dbo.sp_VitalOlcumKaydet @HastaId = @hastaId, @KullaniciId = @kullaniciId, @TurKod = @tur, @Deger = @deger,
          @OlcumZamani = @OlcumAni, @Kaynak = @kaynak, @Notlar = @notlar,
          @OlcumId = @Id OUTPUT, @Durum = @Durum OUTPUT, @BildirimSayisi = @Bildirim OUTPUT;
     SELECT o.OlcumId, t.Kod, t.Ad, t.Birim, t.KritikAlt, t.KritikUst, o.Deger, @Durum AS Durum,
            ${ZAMAN('o.OlcumZamani')} AS OlcumZamani, o.Kaynak, o.Notlar, @Bildirim AS BildirimSayisi
     FROM dbo.VitalOlcum o JOIN dbo.VitalTur t ON t.VitalTurId = o.VitalTurId
     WHERE o.OlcumId = @Id;`,
    {
      hastaId: [sql.Int, hastaId],
      kullaniciId: [sql.Int, kullaniciId],
      tur: [sql.VarChar(20), tur],
      deger: [sql.Decimal(7, 2), deger],
      zaman: [sql.VarChar(19), zaman ?? null],
      kaynak: [sql.VarChar(10), kaynak],
      notlar: [sql.NVarChar(200), notlar ?? null],
    },
  )
  return {
    olcumId: String(r.OlcumId),
    kod: r.Kod,
    ad: r.Ad,
    birim: r.Birim,
    kritikAlt: sayi(r.KritikAlt),
    kritikUst: sayi(r.KritikUst),
    deger: sayi(r.Deger),
    durum: r.Durum,
    olcumZamani: r.OlcumZamani,
    kaynak: r.Kaynak,
    notlar: r.Notlar ?? null,
    bildirimSayisi: r.BildirimSayisi ?? 0,
  }
}

/* ---------- KPI raporlama (dw.vw_KpiPanosu, dw.vw_AylikKpi, dbo.fn_KpiDurumu) ---------- */

export async function kpi({ aySayisi }) {
  const [[panel], aylik, [durum]] = await sorgu(
    `SELECT TedaviUyumOrani, GecikenDozSayisi, AsiTamamlanmaOrani, KarsilanmayanTalep, KritikVitalUyari FROM dw.vw_KpiPanosu;
     SELECT a.Yil, a.Ay, a.PlanlananDoz, a.TedaviUyumOrani, a.GecikenDozSayisi, a.KacirilanDozSayisi,
            a.AsiTamamlanmaOrani, a.KarsilanmayanTalep, a.KritikVitalUyari
     FROM (SELECT TOP (@aySayisi) * FROM dw.vw_AylikKpi
           WHERE Yil * 100 + Ay <= YEAR(SYSDATETIME()) * 100 + MONTH(SYSDATETIME())
           ORDER BY Yil DESC, Ay DESC) a
     ORDER BY a.Yil, a.Ay;
     SELECT ${ZAMAN('SonEtlZamani')} AS SonEtlZamani, VeriYasiDakika, GuncelMi FROM dbo.fn_KpiDurumu();`,
    { aySayisi: [sql.Int, aySayisi] },
    { tumKayitKumeleri: true },
  )
  return {
    panel: {
      tedaviUyumOrani: sayi(panel?.TedaviUyumOrani),
      gecikenDozSayisi: panel?.GecikenDozSayisi ?? 0,
      asiTamamlanmaOrani: sayi(panel?.AsiTamamlanmaOrani),
      karsilanmayanTalep: panel?.KarsilanmayanTalep ?? 0,
      kritikVitalUyari: panel?.KritikVitalUyari ?? 0,
    },
    aylik: aylik.map((r) => ({
      yil: r.Yil,
      ay: r.Ay,
      planlananDoz: r.PlanlananDoz,
      tedaviUyumOrani: sayi(r.TedaviUyumOrani),
      gecikenDozSayisi: r.GecikenDozSayisi,
      kacirilanDozSayisi: r.KacirilanDozSayisi,
      asiTamamlanmaOrani: sayi(r.AsiTamamlanmaOrani),
      karsilanmayanTalep: r.KarsilanmayanTalep,
      kritikVitalUyari: r.KritikVitalUyari,
    })),
    veri: {
      sonEtlZamani: durum?.SonEtlZamani ?? null,
      veriYasiDakika: durum?.VeriYasiDakika ?? null,
      guncelMi: Boolean(durum?.GuncelMi),
    },
  }
}

export async function kpiYenile({ gun }) {
  const [r] = await sorgu(
    `SET NOCOUNT ON;
     DECLARE @Satir INT;
     EXEC dbo.sp_KpiYenile @Gun = @gun, @YuklenenSatir = @Satir OUTPUT;
     SELECT ISNULL(@Satir, 0) AS YuklenenSatir, ${ZAMAN('SonEtlZamani')} AS SonEtlZamani FROM dbo.fn_KpiDurumu();`,
    { gun: [sql.Int, gun] },
  )
  return { yuklenenSatir: r?.YuklenenSatir ?? 0, sonEtlZamani: r?.SonEtlZamani ?? null }
}

function hucre(satir, parca) {
  const anahtar = Object.keys(satir).find((k) => k.toLowerCase().includes(parca.toLowerCase()))
  return anahtar ? satir[anahtar] : null
}

function yillikSatir(satir) {
  return {
    yil: Number(hucre(satir, 'MEMBER_CAPTION') ?? hucre(satir, 'Yil') ?? hucre(satir, '[Yil]')) || null,
    planlananDoz: sayi(hucre(satir, 'PlanlananDoz')),
    zamanindaAlinan: sayi(hucre(satir, 'ZamanindaAlinan')),
    uyumOrani: sayi(hucre(satir, 'UyumOrani')),
    gecikmeOrtalamasi: sayi(hucre(satir, 'GecikmeOrtalamasi')),
    talepSayisi: sayi(hucre(satir, 'TalepSayisi')),
    karsilanmayanSayisi: sayi(hucre(satir, 'KarsilanmayanSayisi')),
    karsilanmamaOrani: sayi(hucre(satir, 'KarsilanmamaOrani')),
    olcumSayisi: sayi(hucre(satir, 'OlcumSayisi')),
    kritikSayisi: sayi(hucre(satir, 'KritikSayisi')),
    kritikOlcumOrani: sayi(hucre(satir, 'KritikOlcumOrani')),
  }
}

async function olapAdomd() {
  const { spawnSync } = await import('node:child_process')
  const { fileURLToPath } = await import('node:url')
  const path = await import('node:path')
  const kok = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
  const betik = path.join(kok, 'scripts', 'vtys', 'OlapSorgu.ps1')
  const sonuc = spawnSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false; $OutputEncoding = [Console]::OutputEncoding; & '${betik.replace(/'/g, "''")}'`,
    ],
    { encoding: 'utf8', timeout: 30000 },
  )
  if (sonuc.status !== 0) {
    throw new Error((sonuc.stderr || sonuc.stdout || 'SSAS sorgusu başarısız').trim())
  }
  return JSON.parse(sonuc.stdout)
}

function vitalSatir(satir) {
  return {
    ad: String(hucre(satir, 'MEMBER_CAPTION') ?? hucre(satir, 'Ad') ?? ''),
    olcumSayisi: sayi(hucre(satir, 'OlcumSayisi')),
    kritikSayisi: sayi(hucre(satir, 'KritikSayisi')),
  }
}

function bolgeSatir(satir) {
  return {
    il: String(hucre(satir, 'MEMBER_CAPTION') ?? hucre(satir, 'Il') ?? ''),
    talepSayisi: sayi(hucre(satir, 'TalepSayisi')),
    karsilanmayanSayisi: sayi(hucre(satir, 'KarsilanmayanSayisi')),
  }
}

function olapGovde(kaynak, yillik, vital, bolge) {
  return {
    kaynak,
    katalog: 'EIlacOLAP',
    kup: 'EIlac',
    yillik,
    vital,
    bolge,
  }
}

/* SSAS küpü: önce SQL bağlı sunucu, olmazsa yerel Adomd. */
export async function olap() {
  try {
    const [yillik = [], vital = [], bolge = []] = await sorgu(
      'EXEC dbo.sp_OlapKupuOku;',
      {},
      { tumKayitKumeleri: true },
    )
    if (!yillik.length) throw new Error('SSAS bağlı sunucu boş sonuç döndü.')
    return olapGovde('ssas-bagli-sunucu', yillik.map(yillikSatir), vital.map(vitalSatir), bolge.map(bolgeSatir))
  } catch {
    const ham = await olapAdomd()
    const dizi = (x) => (Array.isArray(x) ? x : x ? [x] : [])
    return olapGovde(
      ham.kaynak ?? 'ssas',
      dizi(ham.yillik).map(yillikSatir),
      dizi(ham.vital).map(vitalSatir),
      dizi(ham.bolge).map(bolgeSatir),
    )
  }
}
