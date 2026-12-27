// Yakın servisinin TEK veri erişim modülü. İş kuralları SQL'dedir (database/16_yakin_asi_ilac_tanima.sql, bölüm A);
// burada parametreli çağrı ve satır -> nesne dönüşümü yapılır. Tarih/zamanlar SQL'de metne çevrilir
// (CONVERT ..., 23 / 126) ki sürücünün UTC dönüşümü günü kaydırmasın. Testlerde test/sahte-depo.js kullanılır.
import { sorgu, sql } from './baglanti.js'

const TARIH = (kolon) => `CONVERT(VARCHAR(10), ${kolon}, 23)`
const ZAMAN = (kolon) => `CONVERT(VARCHAR(19), ${kolon}, 126)`
const BUGUN = 'CAST(SYSDATETIME() AS DATE)'
const bit = (v) => (v === null || v === undefined ? null : v ? 1 : 0)

export async function saglik() {
  await sorgu('SELECT 1 AS Tamam')
  return { veritabani: 'hazir' }
}

export async function bugun() {
  const [r] = await sorgu(`SELECT ${TARIH(BUGUN)} AS Bugun`)
  return r.Bugun
}

export async function hastaErisimi(hastaId, kullaniciId) {
  const [r] = await sorgu(
    `SELECT dbo.fn_HastaErisimVarMi(@hastaId, @kullaniciId) AS Erisim,
            CASE WHEN EXISTS (SELECT 1 FROM dbo.Hasta WHERE HastaId = @hastaId) THEN 1 ELSE 0 END AS HastaVar;`,
    { hastaId: [sql.Int, hastaId], kullaniciId: [sql.Int, kullaniciId] },
  )
  return { erisim: Boolean(r?.Erisim), hastaVar: Boolean(r?.HastaVar) }
}

export async function hastalarim(kullaniciId) {
  const [hastalar, dozlar] = await sorgu(
    `DECLARE @Liste TABLE (HastaId INT PRIMARY KEY);
     INSERT INTO @Liste (HastaId)
     SELECT h.HastaId FROM dbo.Hasta h
     WHERE dbo.fn_AktifRolKodu(@k) IS NOT NULL
       AND (h.KullaniciId = @k
            OR EXISTS (SELECT 1 FROM dbo.HastaYakin y WHERE y.HastaId = h.HastaId AND y.YakinKullaniciId = @k)
            OR dbo.fn_AktifRolKodu(@k) = N'ADMIN');

     SELECT h.HastaId, h.Ad + N' ' + h.Soyad AS AdSoyad, ${TARIH('h.DogumTarihi')} AS DogumTarihi,
            dbo.fn_YasHesapla(h.DogumTarihi, ${BUGUN}) AS Yas, h.OnayModu,
            CASE
              WHEN h.KullaniciId = @k THEN 'HASTA'
              WHEN EXISTS (SELECT 1 FROM dbo.HastaYakin y2 WHERE y2.HastaId = h.HastaId AND y2.YakinKullaniciId = @k) THEN 'YAKIN'
              ELSE 'ADMIN'
            END AS Taraf, y.Iliski,
            m.DozOnay, dbo.fn_IlacEklemeYetkisi(h.HastaId, @k) AS IlacEkler, dbo.fn_YakinYonetimYetkisi(h.HastaId, @k) AS YakinYonetir,
            dbo.fn_TedaviUyumOrani(h.HastaId, DATEADD(DAY, -30, ${BUGUN}), ${BUGUN}) AS Uyum30
     FROM @Liste l
     JOIN dbo.Hasta h ON h.HastaId = l.HastaId
     LEFT JOIN dbo.HastaYakin y ON y.HastaId = h.HastaId AND y.YakinKullaniciId = @k
     OUTER APPLY (SELECT TOP (1) DozOnay FROM dbo.fn_YakinYetkiMatrisi(h.HastaId) WHERE KullaniciId = @k) m
     ORDER BY CASE WHEN h.KullaniciId = @k THEN 0 ELSE 1 END, h.Ad, h.Soyad;

     SELECT b.HastaId, b.Durum, b.GecikmeDakika
     FROM dbo.vw_BugunkuDozlar b JOIN @Liste l ON l.HastaId = b.HastaId;`,
    { k: [sql.Int, kullaniciId] },
    { tumKayitKumeleri: true },
  )
  return hastalar.map((h) => ({
    hastaId: h.HastaId,
    adSoyad: h.AdSoyad,
    dogumTarihi: h.DogumTarihi,
    yas: h.Yas,
    onayModu: h.OnayModu,
    taraf: h.Taraf,
    iliski: h.Iliski ?? null,
    benimYetkilerim: { dozOnay: h.DozOnay ?? 'HAYIR', ilacEkler: Boolean(h.IlacEkler), yakinYonetir: Boolean(h.YakinYonetir) },
    uyumYuzdesi30Gun: h.Uyum30 === null ? null : Number(h.Uyum30),
    bugunDozlari: dozlar.filter((d) => d.HastaId === h.HastaId).map((d) => ({ durum: d.Durum, gecikmeDakika: d.GecikmeDakika })),
  }))
}

export async function durum(hastaId, kullaniciId, gun) {
  const [[ust], dozlar, gunluk, [uyum]] = await sorgu(
    `SELECT ${TARIH(BUGUN)} AS Bugun, h.HastaId, h.Ad + N' ' + h.Soyad AS AdSoyad, h.OnayModu,
            dbo.fn_YasHesapla(h.DogumTarihi, ${BUGUN}) AS Yas
     FROM dbo.Hasta h WHERE h.HastaId = @h;

     SELECT b.DozId, b.IlacId, b.IlacAd, b.DozMiktari, i.Form, dbo.fn_DozMetni(b.DozMiktari, i.Form) AS DozMetni, b.AclikTokluk,
            ${ZAMAN('b.OrijinalZaman')} AS OrijinalZaman, ${ZAMAN('b.PlanlananZaman')} AS PlanlananZaman,
            ${ZAMAN('b.GerceklesenZaman')} AS GerceklesenZaman, b.Durum, b.KaydirmaDakika, b.UyariSayisi, b.GecikmeDakika,
            d.IsaretleyenKullaniciId, u.Ad + N' ' + u.Soyad AS IsaretleyenAdSoyad,
            CASE WHEN d.IsaretleyenKullaniciId = h.KullaniciId THEN 1 ELSE 0 END AS IsaretleyenKendisiMi,
            CASE WHEN b.Durum = 'BEKLIYOR' THEN dbo.fn_OnayYetkisiVarMi(b.DozId, @k) ELSE 0 END AS OnaylayabilirMi
     FROM dbo.vw_BugunkuDozlar b
     JOIN dbo.DozPlani d   ON d.DozId = b.DozId
     JOIN dbo.Ilac i       ON i.IlacId = b.IlacId
     JOIN dbo.Hasta h      ON h.HastaId = b.HastaId
     LEFT JOIN dbo.Kullanici u ON u.KullaniciId = d.IsaretleyenKullaniciId
     WHERE b.HastaId = @h
     ORDER BY b.PlanlananZaman, b.IlacAd;

     SELECT ${TARIH('CAST(g.OrijinalZaman AS DATE)')} AS Gun, COUNT(*) AS Planlanan,
            SUM(CASE WHEN g.Durum = 'ALINDI' THEN 1 ELSE 0 END) AS Zamaninda,
            SUM(CASE WHEN g.Durum = 'GEC_ALINDI' THEN 1 ELSE 0 END) AS Gec,
            SUM(CASE WHEN g.Durum = 'KACIRILDI' THEN 1 ELSE 0 END) AS Kacirilan,
            SUM(CASE WHEN g.Durum = 'BEKLIYOR' THEN 1 ELSE 0 END) AS Bekleyen
     FROM dbo.fn_HastaDozGecmisi(@h, @gun) g
     WHERE g.Durum <> 'IPTAL'
     GROUP BY CAST(g.OrijinalZaman AS DATE)
     ORDER BY CAST(g.OrijinalZaman AS DATE) DESC;

     SELECT dbo.fn_TedaviUyumOrani(@h, DATEADD(DAY, -30, ${BUGUN}), ${BUGUN}) AS Uyum30;`,
    { h: [sql.Int, hastaId], k: [sql.Int, kullaniciId], gun: [sql.Int, gun] },
    { tumKayitKumeleri: true },
  )
  return {
    bugun: ust.Bugun,
    hasta: { hastaId: ust.HastaId, adSoyad: ust.AdSoyad, yas: ust.Yas, onayModu: ust.OnayModu },
    dozlar: dozlar.map((d) => ({
      dozId: Number(d.DozId),
      ilacId: d.IlacId,
      ilacAd: d.IlacAd,
      dozMiktari: Number(d.DozMiktari),
      dozMetni: d.DozMetni,
      aclikTokluk: d.AclikTokluk ?? null,
      orijinalZaman: d.OrijinalZaman,
      planlananZaman: d.PlanlananZaman,
      gerceklesenZaman: d.GerceklesenZaman ?? null,
      durum: d.Durum,
      kaydirmaDakika: d.KaydirmaDakika,
      uyariSayisi: d.UyariSayisi,
      gecikmeDakika: d.GecikmeDakika,
      isaretleyen: d.IsaretleyenKullaniciId
        ? { kullaniciId: d.IsaretleyenKullaniciId, adSoyad: d.IsaretleyenAdSoyad, kendisiMi: Boolean(d.IsaretleyenKendisiMi) }
        : null,
      onaylayabilirMi: Boolean(d.OnaylayabilirMi),
    })),
    gunluk: gunluk.map((g) => ({
      gun: g.Gun,
      planlanan: g.Planlanan,
      zamaninda: g.Zamaninda,
      gec: g.Gec,
      kacirilan: g.Kacirilan,
      bekleyen: g.Bekleyen,
    })),
    uyum30: uyum?.Uyum30 === null || uyum?.Uyum30 === undefined ? null : Number(uyum.Uyum30),
  }
}

export async function yakinMatrisi(hastaId) {
  const [[h], satirlar] = await sorgu(
    `SELECT h.Ad + N' ' + h.Soyad AS AdSoyad, h.OnayModu, CASE WHEN h.KullaniciId IS NULL THEN 0 ELSE 1 END AS HesabiVarMi
     FROM dbo.Hasta h WHERE h.HastaId = @h;
     SELECT m.Taraf, m.KullaniciId, m.HastaYakinId, m.Iliski, m.AdSoyad, m.Eposta, m.DozOnay,
            m.Gorur, m.IlacEkler, m.YakinYonetir, m.BildirimAlir, ${TARIH('m.OlusturmaZamani')} AS EklenmeTarihi
     FROM dbo.fn_YakinYetkiMatrisi(@h) m
     ORDER BY CASE m.Taraf WHEN 'HASTA' THEN 0 ELSE 1 END, m.AdSoyad;`,
    { h: [sql.Int, hastaId] },
    { tumKayitKumeleri: true },
  )
  return {
    hastaAdSoyad: h.AdSoyad,
    onayModu: h.OnayModu,
    hesabiVarMi: Boolean(h.HesabiVarMi),
    satirlar: satirlar.map((s) => ({
      taraf: s.Taraf,
      kullaniciId: s.KullaniciId,
      hastaYakinId: s.HastaYakinId ?? null,
      iliski: s.Iliski ?? null,
      adSoyad: s.AdSoyad,
      eposta: s.Eposta,
      dozOnay: s.DozOnay,
      gorur: Boolean(s.Gorur),
      ilacEkler: Boolean(s.IlacEkler),
      yakinYonetir: Boolean(s.YakinYonetir),
      bildirimAlir: Boolean(s.BildirimAlir),
      eklenmeTarihi: s.EklenmeTarihi,
    })),
  }
}

export async function yetkilerim(hastaId, kullaniciId) {
  const [r] = await sorgu(
    `SELECT dbo.fn_YakinYonetimYetkisi(@h, @k) AS YakinYonetir, dbo.fn_IlacEklemeYetkisi(@h, @k) AS IlacEkler,
            (SELECT TOP (1) DozOnay FROM dbo.fn_YakinYetkiMatrisi(@h) WHERE KullaniciId = @k) AS DozOnay;`,
    { h: [sql.Int, hastaId], k: [sql.Int, kullaniciId] },
  )
  return { dozOnay: r.DozOnay ?? 'HAYIR', ilacEkler: Boolean(r.IlacEkler), yakinYonetir: Boolean(r.YakinYonetir) }
}

export async function yakinEkle({ hastaId, islemYapanId, eposta, iliski, onayYetkisi, ilacEklemeYetkisi, yakinYonetimYetkisi, bildirimAlir }) {
  const [r] = await sorgu(
    `DECLARE @Id INT;
     EXEC dbo.sp_HastaYakinEkle @HastaId = @h, @IslemYapanKullaniciId = @k, @YakinEposta = @eposta, @Iliski = @iliski,
          @OnayYetkisi = @onay, @IlacEklemeYetkisi = @ilac, @YakinYonetimYetkisi = @yonetim, @BildirimAlir = @bildirim,
          @HastaYakinId = @Id OUTPUT;
     SELECT @Id AS HastaYakinId;`,
    {
      h: [sql.Int, hastaId],
      k: [sql.Int, islemYapanId],
      eposta: [sql.VarChar(120), eposta],
      iliski: [sql.VarChar(15), iliski],
      onay: [sql.Bit, bit(onayYetkisi)],
      ilac: [sql.Bit, bit(ilacEklemeYetkisi)],
      yonetim: [sql.Bit, bit(yakinYonetimYetkisi)],
      bildirim: [sql.Bit, bit(bildirimAlir)],
    },
  )
  return { hastaYakinId: r.HastaYakinId }
}

export async function yakinGuncelle({ hastaId, islemYapanId, yakinKullaniciId, iliski, onayYetkisi, ilacEklemeYetkisi, yakinYonetimYetkisi, bildirimAlir }) {
  await sorgu(
    `EXEC dbo.sp_HastaYakinGuncelle @HastaId = @h, @IslemYapanKullaniciId = @k, @YakinKullaniciId = @y, @Iliski = @iliski,
          @OnayYetkisi = @onay, @IlacEklemeYetkisi = @ilac, @YakinYonetimYetkisi = @yonetim, @BildirimAlir = @bildirim;`,
    {
      h: [sql.Int, hastaId],
      k: [sql.Int, islemYapanId],
      y: [sql.Int, yakinKullaniciId],
      iliski: [sql.VarChar(15), iliski],
      onay: [sql.Bit, bit(onayYetkisi)],
      ilac: [sql.Bit, bit(ilacEklemeYetkisi)],
      yonetim: [sql.Bit, bit(yakinYonetimYetkisi)],
      bildirim: [sql.Bit, bit(bildirimAlir)],
    },
  )
}

export async function yakinKaldir({ hastaId, islemYapanId, yakinKullaniciId }) {
  await sorgu('EXEC dbo.sp_HastaYakinKaldir @HastaId = @h, @IslemYapanKullaniciId = @k, @YakinKullaniciId = @y;', {
    h: [sql.Int, hastaId],
    k: [sql.Int, islemYapanId],
    y: [sql.Int, yakinKullaniciId],
  })
}

export async function onayModuGuncelle({ hastaId, islemYapanId, onayModu }) {
  await sorgu('EXEC dbo.sp_HastaOnayModuGuncelle @HastaId = @h, @IslemYapanKullaniciId = @k, @OnayModu = @mod;', {
    h: [sql.Int, hastaId],
    k: [sql.Int, islemYapanId],
    mod: [sql.VarChar(15), onayModu],
  })
}

export async function ilaclar(hastaId) {
  const satirlar = await sorgu(
    `SELECT k.ReceteKalemId, r.ReceteId, i.IlacId, i.Barkod, i.Ad AS IlacAd, i.Form, k.DozMiktari,
            dbo.fn_DozMetni(k.DozMiktari, i.Form) AS DozMetni, k.GunlukDozSayisi, s.Saatler,
            ${TARIH('k.BaslangicTarihi')} AS Baslangic, ${TARIH('k.BitisTarihi')} AS Bitis,
            k.KalanAdet, k.KritikStokAdet, r.RaporluMu,
            CASE WHEN r.DoktorId IS NOT NULL THEN 'DOKTOR'
                 WHEN r.EkleyenKullaniciId = h.KullaniciId THEN 'HASTA'
                 WHEN r.EkleyenKullaniciId IS NOT NULL THEN 'YAKIN'
                 ELSE 'BILINMIYOR' END AS Kaynak,
            COALESCE(N'Dr. ' + dr.Ad + N' ' + dr.Soyad, e.Ad + N' ' + e.Soyad) AS EkleyenAdSoyad
     FROM dbo.ReceteKalem k
     JOIN dbo.Recete r ON r.ReceteId = k.ReceteId
     JOIN dbo.Hasta h  ON h.HastaId = r.HastaId
     JOIN dbo.Ilac i   ON i.IlacId = k.IlacId
     LEFT JOIN dbo.Doktor dr   ON dr.DoktorId = r.DoktorId
     LEFT JOIN dbo.Kullanici e ON e.KullaniciId = r.EkleyenKullaniciId
     OUTER APPLY (SELECT STRING_AGG(CONVERT(VARCHAR(5), x.Saat, 108), ',') WITHIN GROUP (ORDER BY x.Sira) AS Saatler
                  FROM dbo.ReceteKalemSaat x WHERE x.ReceteKalemId = k.ReceteKalemId) s
     WHERE r.HastaId = @h AND k.AktifMi = 1 AND k.BitisTarihi >= ${BUGUN}
     ORDER BY i.Ad;`,
    { h: [sql.Int, hastaId] },
  )
  return satirlar.map((r) => ({
    receteKalemId: r.ReceteKalemId,
    receteId: r.ReceteId,
    ilacId: r.IlacId,
    barkod: r.Barkod,
    ilacAd: r.IlacAd,
    form: r.Form,
    dozMiktari: Number(r.DozMiktari),
    dozMetni: r.DozMetni,
    gunlukDozSayisi: r.GunlukDozSayisi,
    saatler: r.Saatler ? r.Saatler.split(',') : [],
    baslangicTarihi: r.Baslangic,
    bitisTarihi: r.Bitis,
    kalanAdet: Number(r.KalanAdet),
    kritikStokAdet: r.KritikStokAdet,
    raporluMu: Boolean(r.RaporluMu),
    ekleyen: { kaynak: r.Kaynak, adSoyad: r.EkleyenAdSoyad ?? null },
  }))
}

// GTIN-14 (karekoddaki 01 alanı) başında 0 varsa 13 haneli barkodla da eşleşir.
export async function barkodlaIlac(barkod) {
  const kisa = barkod.length === 14 && barkod.startsWith('0') ? barkod.slice(1) : barkod
  const [r] = await sorgu('SELECT TOP (1) IlacId, Ad FROM dbo.Ilac WHERE Barkod IN (@b, @k) AND AktifMi = 1;', {
    b: [sql.VarChar(14), barkod],
    k: [sql.VarChar(14), kisa],
  })
  return r ? { ilacId: r.IlacId, ad: r.Ad } : null
}

export async function ilacEkle(g) {
  const [r] = await sorgu(
    `DECLARE @ReceteId INT, @KalemId INT, @Doz INT;
     EXEC dbo.sp_KendiIlacimiEkle @HastaId = @h, @IslemYapanKullaniciId = @k, @IlacId = @ilac, @DozMiktari = @miktar,
          @GunlukDozSayisi = @gunluk, @Saatler = @saatler, @BaslangicTarihi = @bas, @BitisTarihi = @bit,
          @ToplamAdet = @adet, @KritikStokAdet = @kritik, @MinDozAraligiDk = @aralik, @Notlar = @notlar,
          @ReceteId = @ReceteId OUTPUT, @ReceteKalemId = @KalemId OUTPUT, @EklenenDoz = @Doz OUTPUT;
     SELECT @ReceteId AS ReceteId, @KalemId AS ReceteKalemId, @Doz AS EklenenDoz;`,
    {
      h: [sql.Int, g.hastaId],
      k: [sql.Int, g.islemYapanId],
      ilac: [sql.Int, g.ilacId],
      miktar: [sql.Decimal(5, 2), g.dozMiktari],
      gunluk: [sql.TinyInt, g.gunlukDozSayisi],
      saatler: [sql.VarChar(60), g.saatler.join(',')],
      bas: [sql.VarChar(10), g.baslangicTarihi],
      bit: [sql.VarChar(10), g.bitisTarihi],
      adet: [sql.Int, g.toplamAdet],
      kritik: [sql.Int, g.kritikStokAdet],
      aralik: [sql.SmallInt, g.minDozAraligiDk],
      notlar: [sql.NVarChar(500), g.notlar],
    },
  )
  return { receteId: r.ReceteId, receteKalemId: r.ReceteKalemId, eklenenDoz: r.EklenenDoz }
}

export async function ilacKaldir({ hastaId, islemYapanId, receteKalemId }) {
  const [r] = await sorgu(
    `EXEC dbo.sp_IlacKaydiniKaldir @HastaId = @h, @IslemYapanKullaniciId = @k, @ReceteKalemId = @kalem;`,
    {
      h: [sql.Int, hastaId],
      k: [sql.Int, islemYapanId],
      kalem: [sql.Int, receteKalemId],
    },
  )
  return { receteKalemId: r.ReceteKalemId, ilacAd: r.IlacAd }
}
