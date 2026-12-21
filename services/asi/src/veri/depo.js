// Aşı servisinin TEK veri erişim modülü. İş kuralları SQL'dedir (database/16_yakin_asi_ilac_tanima.sql, bölüm B).
// Tarihler SQL'de metne çevrilir (CONVERT ..., 23). Testlerde test/sahte-depo.js kullanılır.
import { sorgu, sql } from './baglanti.js'

const TARIH = (kolon) => `CONVERT(VARCHAR(10), ${kolon}, 23)`
const BUGUN = 'CAST(SYSDATETIME() AS DATE)'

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

const kisi = (r) => ({
  hastaId: r.HastaId,
  adSoyad: r.AdSoyad,
  dogumTarihi: r.DogumTarihi,
  yas: r.Yas,
  yasAy: r.YasAy,
  cinsiyet: r.Cinsiyet,
  taraf: r.Taraf,
  iliski: r.Iliski ?? null,
  isaretleyebilir: Boolean(r.Yazabilir),
})

const KISI_KOLONLARI = `h.HastaId, h.Ad + N' ' + h.Soyad AS AdSoyad, ${TARIH('h.DogumTarihi')} AS DogumTarihi,
       dbo.fn_YasHesapla(h.DogumTarihi, ${BUGUN}) AS Yas,
       DATEDIFF(MONTH, h.DogumTarihi, ${BUGUN}) - CASE WHEN DAY(h.DogumTarihi) > DAY(${BUGUN}) THEN 1 ELSE 0 END AS YasAy,
       h.Cinsiyet, CASE WHEN h.KullaniciId = @k THEN 'KENDISI' WHEN y.HastaYakinId IS NOT NULL THEN 'YAKIN' ELSE 'DIGER' END AS Taraf, y.Iliski,
       dbo.fn_AsiYazmaYetkisi(h.HastaId, @k) AS Yazabilir`

// Kullanıcının kendisi ve yakını olduğu kişiler (ebeveyn -> çocuklar).
export async function erisilenKisiler(kullaniciId) {
  const satirlar = await sorgu(
    `SELECT ${KISI_KOLONLARI}
     FROM dbo.Hasta h
     LEFT JOIN dbo.HastaYakin y ON y.HastaId = h.HastaId AND y.YakinKullaniciId = @k
     WHERE dbo.fn_AktifRolKodu(@k) IS NOT NULL AND (h.KullaniciId = @k OR y.HastaYakinId IS NOT NULL)
     ORDER BY h.DogumTarihi DESC;`,
    { k: [sql.Int, kullaniciId] },
  )
  return satirlar.map(kisi)
}

export async function hastaBilgisi(hastaId, kullaniciId) {
  const [r] = await sorgu(
    `SELECT ${KISI_KOLONLARI}
     FROM dbo.Hasta h
     LEFT JOIN dbo.HastaYakin y ON y.HastaId = h.HastaId AND y.YakinKullaniciId = @k
     WHERE h.HastaId = @h;`,
    { h: [sql.Int, hastaId], k: [sql.Int, kullaniciId] },
  )
  return kisi(r)
}

// Eksik aşı satırlarını doğum tarihine göre üretir, geçmiş planlıları GECIKTI yapar. Eklenen satır sayısını döner.
export async function takvimHazirla(hastaId) {
  const [r] = await sorgu(
    `DECLARE @n INT;
     EXEC dbo.sp_AsiTakvimiOlustur @HastaId = @h, @EklenenSayisi = @n OUTPUT;
     SELECT @n AS Eklenen;`,
    { h: [sql.Int, hastaId] },
  )
  return r?.Eklenen ?? 0
}

export async function asiKayitlari(hastaId) {
  const satirlar = await sorgu(
    `SELECT v.AsiKaydiId, v.AsiKod, v.AsiAd, v.DozSirasi, v.DozEtiketi, v.OnerilenAy, v.Aciklama,
            ${TARIH('v.PlanlananTarih')} AS PlanlananTarih, ${TARIH('v.UygulananTarih')} AS UygulananTarih,
            v.UygulayanKurum, v.TakipDurumu, v.KalanGun
     FROM dbo.vw_AsiTakvimiDetay v
     JOIN dbo.AsiTanim t ON t.AsiTanimId = v.AsiTanimId
     WHERE v.HastaId = @h AND (t.AktifMi = 1 OR v.Durum = 'UYGULANDI')
     ORDER BY v.PlanlananTarih, v.AsiAd, v.DozSirasi;`,
    { h: [sql.Int, hastaId] },
  )
  return satirlar.map((r) => ({
    asiKaydiId: r.AsiKaydiId,
    kod: r.AsiKod,
    asiAd: r.AsiAd,
    dozSirasi: r.DozSirasi,
    dozEtiketi: r.DozEtiketi ?? null,
    onerilenAy: r.OnerilenAy,
    aciklama: r.Aciklama ?? null,
    planlananTarih: r.PlanlananTarih,
    uygulananTarih: r.UygulananTarih ?? null,
    uygulayanKurum: r.UygulayanKurum ?? null,
    takipDurumu: r.TakipDurumu,
    kalanGun: r.KalanGun,
  }))
}

export async function asiKaydiHastasi(asiKaydiId) {
  const [r] = await sorgu('SELECT HastaId FROM dbo.AsiKaydi WHERE AsiKaydiId = @a;', { a: [sql.Int, asiKaydiId] })
  return r?.HastaId ?? null
}

export async function uygulandi({ asiKaydiId, kullaniciId, uygulananTarih, kurum }) {
  await sorgu(
    'EXEC dbo.sp_AsiUygulandiIsaretle @AsiKaydiId = @a, @KullaniciId = @k, @UygulananTarih = @t, @UygulayanKurum = @kurum;',
    { a: [sql.Int, asiKaydiId], k: [sql.Int, kullaniciId], t: [sql.VarChar(10), uygulananTarih], kurum: [sql.NVarChar(120), kurum] },
  )
}

export async function geriAl({ asiKaydiId, kullaniciId }) {
  const [r] = await sorgu(
    `EXEC dbo.sp_AsiGeriAl @AsiKaydiId = @a, @KullaniciId = @k;
     SELECT Durum FROM dbo.AsiKaydi WHERE AsiKaydiId = @a;`,
    { a: [sql.Int, asiKaydiId], k: [sql.Int, kullaniciId] },
  )
  return r.Durum
}

export async function bildirimUret() {
  const [r] = await sorgu(
    `DECLARE @n INT;
     EXEC dbo.sp_AsiBildirimleriUret @BildirimSayisi = @n OUTPUT;
     SELECT @n AS BildirimSayisi;`,
  )
  return { bildirimSayisi: r?.BildirimSayisi ?? 0 }
}
