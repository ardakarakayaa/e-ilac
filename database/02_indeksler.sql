/* =====================================================================
   e-İlaç | 02 - Performans indeksleri (NONCLUSTERED, filtered, covering)
   Her indeksin üstünde hangi sorguyu hızlandırdığı yazılıdır.
   ===================================================================== */
USE EIlacDB;
GO

-- Hatırlatıcı taraması: "zamanı gelmiş, bekleyen dozlar" (sp_KacirilanDozlariIsle, vw_BugunkuDozlar)
CREATE NONCLUSTERED INDEX IX_DozPlani_Bekleyen
    ON dbo.DozPlani (PlanlananZaman)
    INCLUDE (ReceteKalemId, UyariSayisi)
    WHERE Durum = 'BEKLIYOR';

-- Geç doz kaydırma: aynı kalemin sonraki dozları (sp_DozAlimKaydet)
CREATE NONCLUSTERED INDEX IX_DozPlani_Kalem_Zaman
    ON dbo.DozPlani (ReceteKalemId, PlanlananZaman)
    INCLUDE (Durum, GerceklesenZaman, KaydirmaDakika);

-- Hastanın reçeteleri ve raporlu ilaç takibi
CREATE NONCLUSTERED INDEX IX_Recete_Hasta ON dbo.Recete (HastaId, ReceteTarihi DESC) INCLUDE (DoktorId, RaporluMu, RaporBitis);
CREATE NONCLUSTERED INDEX IX_Recete_RaporBitis ON dbo.Recete (RaporBitis) INCLUDE (HastaId, DoktorId) WHERE RaporluMu = 1;
CREATE NONCLUSTERED INDEX IX_ReceteKalem_Ilac ON dbo.ReceteKalem (IlacId) INCLUDE (ReceteId, KalanAdet);

-- İlaç arama (ad / etken madde ile muadil)
CREATE NONCLUSTERED INDEX IX_Ilac_Ad ON dbo.Ilac (Ad) INCLUDE (Barkod, EtkenMaddeId, Form);
CREATE NONCLUSTERED INDEX IX_Ilac_EtkenMadde ON dbo.Ilac (EtkenMaddeId) INCLUDE (Ad, Barkod) WHERE AktifMi = 1;

-- Bildirim kutusu (okunmamışlar üstte)
CREATE NONCLUSTERED INDEX IX_Bildirim_Kutu ON dbo.Bildirim (KullaniciId, OkunduMu, OlusturmaZamani DESC) INCLUDE (Tur, Mesaj);

-- Aşı takvimi ve geciken aşılar
CREATE NONCLUSTERED INDEX IX_AsiKaydi_Hasta ON dbo.AsiKaydi (HastaId, PlanlananTarih) INCLUDE (Durum, AsiTanimId);
CREATE NONCLUSTERED INDEX IX_AsiKaydi_Planlanan ON dbo.AsiKaydi (PlanlananTarih) INCLUDE (HastaId, AsiTanimId) WHERE Durum = 'PLANLANDI';

-- Vital trend grafikleri
CREATE NONCLUSTERED INDEX IX_VitalOlcum_Hasta_Tur ON dbo.VitalOlcum (HastaId, VitalTurId, OlcumZamani DESC) INCLUDE (Deger);

-- Yakın / doktor erişimi
CREATE NONCLUSTERED INDEX IX_HastaYakin_Yakin ON dbo.HastaYakin (YakinKullaniciId) INCLUDE (HastaId, OnayYetkisiVarMi);

-- Stok defteri ve karşılanmayan talep haritası
CREATE NONCLUSTERED INDEX IX_StokHareket_Kalem ON dbo.IlacStokHareket (ReceteKalemId, HareketZamani DESC) INCLUDE (HareketTipi, Miktar);
CREATE NONCLUSTERED INDEX IX_IlacTalep_Bolge ON dbo.IlacTalep (Il, Ilce, TalepZamani) INCLUDE (IlacId, Durum);
CREATE NONCLUSTERED INDEX IX_DozKaydirmaLog_Doz ON dbo.DozKaydirmaLog (DozId, KayitZamani);
CREATE NONCLUSTERED INDEX IX_Eczane_Bolge ON dbo.Eczane (Il, Ilce) INCLUDE (NobetciMi, GuvenSkoru);
/* Aynı kullanıcı aynı ilaç için tek aktif "gelince haber ver" kaydı tutabilir. */
CREATE UNIQUE NONCLUSTERED INDEX UX_StokHaberVer_Aktif ON dbo.StokHaberVer (KullaniciId, IlacId) WHERE Durum = 'AKTIF';
CREATE NONCLUSTERED INDEX IX_StokHaberVer_IlacBolge ON dbo.StokHaberVer (IlacId, Il) INCLUDE (KullaniciId) WHERE Durum = 'AKTIF';
CREATE NONCLUSTERED INDEX IX_IlacAyirtma_Aktif ON dbo.IlacAyirtma (BitisZamani) INCLUDE (EczaneId, IlacId) WHERE Durum IN ('BEKLIYOR','ONAYLANDI');

-- Gateway denetim kaydı
CREATE NONCLUSTERED INDEX IX_ServisCagriLog_Zaman ON dbo.ServisCagriLog (OlusturmaZamani DESC) INCLUDE (Servis, HttpDurum, SureMs);
GO
