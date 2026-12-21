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
