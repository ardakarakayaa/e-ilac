/* =====================================================================
   e-İlaç | 01 - Normalize tablolar (3NF), PK/FK ilişkileri ve constraint'ler
   Constraint türleri: PRIMARY KEY, FOREIGN KEY, UNIQUE, CHECK, DEFAULT
   İsimlendirme: PK_, FK_, UQ_, CK_, DF_
   ===================================================================== */
USE EIlacDB;
GO

/* ---------- Kimlik ve yetki ---------- */
CREATE TABLE dbo.Rol (
    RolId       TINYINT       NOT NULL CONSTRAINT PK_Rol PRIMARY KEY,
    Kod         VARCHAR(20)   NOT NULL CONSTRAINT UQ_Rol_Kod UNIQUE,
    Ad          NVARCHAR(50)  NOT NULL
);

CREATE TABLE dbo.Kullanici (
    KullaniciId     INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Kullanici PRIMARY KEY,
    RolId           TINYINT        NOT NULL CONSTRAINT FK_Kullanici_Rol REFERENCES dbo.Rol(RolId),
    Ad              NVARCHAR(60)   NOT NULL,
    Soyad           NVARCHAR(60)   NOT NULL,
    Eposta          VARCHAR(120)   MASKED WITH (FUNCTION = 'email()') NOT NULL CONSTRAINT UQ_Kullanici_Eposta UNIQUE,
    Telefon         VARCHAR(20)    MASKED WITH (FUNCTION = 'partial(3,"*****",2)') NULL,
    SifreHash       VARCHAR(200)   MASKED WITH (FUNCTION = 'default()') NOT NULL,
    AktifMi         BIT            NOT NULL CONSTRAINT DF_Kullanici_AktifMi DEFAULT (1),
    SonGirisZamani  DATETIME2(0)   NULL,
    OlusturmaZamani DATETIME2(0)   NOT NULL CONSTRAINT DF_Kullanici_Olusturma DEFAULT (SYSDATETIME()),
    CONSTRAINT CK_Kullanici_Eposta  CHECK (Eposta LIKE '%_@_%._%' AND Eposta NOT LIKE '% %'),
    CONSTRAINT CK_Kullanici_Telefon CHECK (Telefon IS NULL OR Telefon NOT LIKE '%[^0-9+ ]%')
);

/* Hasta: kendi hesabı olmayan çocuk / yaşlı bireyler de hasta olabilir (KullaniciId NULL). */
CREATE TABLE dbo.Hasta (
    HastaId         INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Hasta PRIMARY KEY,
    KullaniciId     INT            NULL CONSTRAINT FK_Hasta_Kullanici REFERENCES dbo.Kullanici(KullaniciId),
    Ad              NVARCHAR(60)   NOT NULL,
    Soyad           NVARCHAR(60)   NOT NULL,
    TcKimlikNo      CHAR(11)       MASKED WITH (FUNCTION = 'partial(3,"******",2)') NULL,
    DogumTarihi     DATE           NOT NULL,
    Cinsiyet        CHAR(1)        NOT NULL CONSTRAINT DF_Hasta_Cinsiyet DEFAULT ('B'),
    KanGrubu        VARCHAR(3)     NULL,
    KronikNot       NVARCHAR(500)  MASKED WITH (FUNCTION = 'default()') NULL,
    /* İlacı içti / içmedi onayını kim verir? */
    OnayModu        VARCHAR(15)    NOT NULL CONSTRAINT DF_Hasta_OnayModu DEFAULT ('HASTA'),
    OlusturmaZamani DATETIME2(0)   NOT NULL CONSTRAINT DF_Hasta_Olusturma DEFAULT (SYSDATETIME()),
    CONSTRAINT CK_Hasta_Tc        CHECK (TcKimlikNo IS NULL OR (TcKimlikNo NOT LIKE '%[^0-9]%' AND LEFT(TcKimlikNo,1) <> '0')),
    CONSTRAINT CK_Hasta_Cinsiyet  CHECK (Cinsiyet IN ('K','E','B')),
    CONSTRAINT CK_Hasta_KanGrubu  CHECK (KanGrubu IS NULL OR KanGrubu IN ('0+','0-','A+','A-','B+','B-','AB+','AB-')),
    CONSTRAINT CK_Hasta_OnayModu  CHECK (OnayModu IN ('HASTA','YAKIN','ORTAK','KRITIKTE_YAKIN')),
    CONSTRAINT CK_Hasta_DogumTarihi CHECK (DogumTarihi >= '1900-01-01')
);

CREATE TABLE dbo.HastaYakin (
    HastaYakinId     INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_HastaYakin PRIMARY KEY,
    HastaId          INT           NOT NULL CONSTRAINT FK_HastaYakin_Hasta REFERENCES dbo.Hasta(HastaId) ON DELETE CASCADE,
    YakinKullaniciId INT           NOT NULL CONSTRAINT FK_HastaYakin_Kullanici REFERENCES dbo.Kullanici(KullaniciId),
    Iliski           VARCHAR(15)   NOT NULL,
    OnayYetkisiVarMi BIT           NOT NULL CONSTRAINT DF_HastaYakin_Onay DEFAULT (0),
    BildirimAlirMi   BIT           NOT NULL CONSTRAINT DF_HastaYakin_Bildirim DEFAULT (1),
    OlusturmaZamani  DATETIME2(0)  NOT NULL CONSTRAINT DF_HastaYakin_Olusturma DEFAULT (SYSDATETIME()),
    CONSTRAINT UQ_HastaYakin UNIQUE (HastaId, YakinKullaniciId),
    CONSTRAINT CK_HastaYakin_Iliski CHECK (Iliski IN ('ES','EBEVEYN','COCUK','KARDES','BAKICI','DIGER'))
);

CREATE TABLE dbo.Doktor (
    DoktorId     INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Doktor PRIMARY KEY,
    KullaniciId  INT            NULL CONSTRAINT FK_Doktor_Kullanici REFERENCES dbo.Kullanici(KullaniciId),
    Ad           NVARCHAR(60)   NOT NULL,
    Soyad        NVARCHAR(60)   NOT NULL,
    Brans        NVARCHAR(80)   NOT NULL,
    Kurum        NVARCHAR(120)  NULL,
    DiplomaNo    VARCHAR(20)    MASKED WITH (FUNCTION = 'partial(2,"****",0)') NOT NULL CONSTRAINT UQ_Doktor_DiplomaNo UNIQUE
);

/* ---------- İlaç kataloğu ---------- */
CREATE TABLE dbo.EtkenMadde (
    EtkenMaddeId INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_EtkenMadde PRIMARY KEY,
    Ad           NVARCHAR(120)  NOT NULL CONSTRAINT UQ_EtkenMadde_Ad UNIQUE,
    AtcKodu      VARCHAR(10)    NULL
);

CREATE TABLE dbo.Ilac (
    IlacId          INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Ilac PRIMARY KEY,
    Barkod          VARCHAR(14)    NOT NULL CONSTRAINT UQ_Ilac_Barkod UNIQUE,
    Ad              NVARCHAR(160)  NOT NULL,
    EtkenMaddeId    INT            NOT NULL CONSTRAINT FK_Ilac_EtkenMadde REFERENCES dbo.EtkenMadde(EtkenMaddeId),
    Form            VARCHAR(20)    NOT NULL,
    Doz             NVARCHAR(40)   NULL,
    Uretici         NVARCHAR(120)  NULL,
    ReceteTuru      VARCHAR(10)    NOT NULL CONSTRAINT DF_Ilac_ReceteTuru DEFAULT ('NORMAL'),
    AktifMi         BIT            NOT NULL CONSTRAINT DF_Ilac_AktifMi DEFAULT (1),
    CONSTRAINT CK_Ilac_Barkod     CHECK (LEN(Barkod) BETWEEN 8 AND 14 AND Barkod NOT LIKE '%[^0-9]%'),
    CONSTRAINT CK_Ilac_Form       CHECK (Form IN ('TABLET','KAPSUL','SURUP','DAMLA','IGNE','KREM','SPREY','DIGER')),
    CONSTRAINT CK_Ilac_ReceteTuru CHECK (ReceteTuru IN ('NORMAL','KIRMIZI','YESIL','MOR','TURUNCU','RECETESIZ'))
);

CREATE TABLE dbo.Prospektus (
    IlacId           INT            NOT NULL CONSTRAINT PK_Prospektus PRIMARY KEY
                                    CONSTRAINT FK_Prospektus_Ilac REFERENCES dbo.Ilac(IlacId) ON DELETE CASCADE,
    Endikasyon       NVARCHAR(1000) NOT NULL,
    KullanimSekli    NVARCHAR(1000) NOT NULL,
    AclikTokluk      VARCHAR(16)    NOT NULL CONSTRAINT DF_Prospektus_AclikTokluk DEFAULT ('FARKETMEZ'),
    YanEtkiler       NVARCHAR(1000) NULL,
    Uyarilar         NVARCHAR(1000) NULL,
    Kaynak           NVARCHAR(200)  NOT NULL CONSTRAINT DF_Prospektus_Kaynak DEFAULT (N'TİTCK KÜB/KT'),
    GuncellemeZamani DATETIME2(0)   NOT NULL CONSTRAINT DF_Prospektus_Guncelleme DEFAULT (SYSDATETIME()),
    CONSTRAINT CK_Prospektus_AclikTokluk CHECK (AclikTokluk IN ('AC','TOK','FARKETMEZ','BELIRTILMEMIS'))
);

/* ---------- Reçete, rapor ve doz planı ---------- */
CREATE TABLE dbo.Recete (
    ReceteId        INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Recete PRIMARY KEY,
    HastaId         INT            NOT NULL CONSTRAINT FK_Recete_Hasta REFERENCES dbo.Hasta(HastaId),
    DoktorId        INT            NULL CONSTRAINT FK_Recete_Doktor REFERENCES dbo.Doktor(DoktorId),
    ReceteNo        VARCHAR(20)    NULL,
    ReceteTarihi    DATE           NOT NULL CONSTRAINT DF_Recete_Tarih DEFAULT (CAST(SYSDATETIME() AS DATE)),
    RaporluMu       BIT            NOT NULL CONSTRAINT DF_Recete_RaporluMu DEFAULT (0),
    RaporBaslangic  DATE           NULL,
    RaporBitis      DATE           NULL,
    KontrolTarihi   DATE           NULL,
    Notlar          NVARCHAR(500)  NULL,
    CONSTRAINT CK_Recete_Rapor CHECK (
        (RaporluMu = 0 AND RaporBaslangic IS NULL AND RaporBitis IS NULL)
        OR (RaporluMu = 1 AND RaporBaslangic IS NOT NULL AND RaporBitis IS NOT NULL AND RaporBitis >= RaporBaslangic))
);

CREATE TABLE dbo.ReceteKalem (
    ReceteKalemId   INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_ReceteKalem PRIMARY KEY,
    ReceteId        INT            NOT NULL CONSTRAINT FK_ReceteKalem_Recete REFERENCES dbo.Recete(ReceteId) ON DELETE CASCADE,
    IlacId          INT            NOT NULL CONSTRAINT FK_ReceteKalem_Ilac REFERENCES dbo.Ilac(IlacId),
    DozMiktari      DECIMAL(5,2)   NOT NULL CONSTRAINT DF_ReceteKalem_DozMiktari DEFAULT (1),
    GunlukDozSayisi TINYINT        NOT NULL,
    MinDozAraligiDk SMALLINT       NOT NULL CONSTRAINT DF_ReceteKalem_MinAralik DEFAULT (240),
    BaslangicTarihi DATE           NOT NULL,
    BitisTarihi     DATE           NOT NULL,
    ToplamAdet      INT            NOT NULL,
    KalanAdet       DECIMAL(7,2)   NOT NULL,
    KritikStokAdet  INT            NOT NULL CONSTRAINT DF_ReceteKalem_KritikStok DEFAULT (5),
    AktifMi         BIT            NOT NULL CONSTRAINT DF_ReceteKalem_AktifMi DEFAULT (1),
    CONSTRAINT UQ_ReceteKalem UNIQUE (ReceteId, IlacId),
    CONSTRAINT CK_ReceteKalem_DozMiktari CHECK (DozMiktari > 0 AND DozMiktari <= 20),
    CONSTRAINT CK_ReceteKalem_Gunluk     CHECK (GunlukDozSayisi BETWEEN 1 AND 8),
    CONSTRAINT CK_ReceteKalem_Aralik     CHECK (MinDozAraligiDk BETWEEN 30 AND 1440),
    CONSTRAINT CK_ReceteKalem_Tarih      CHECK (BitisTarihi >= BaslangicTarihi),
    CONSTRAINT CK_ReceteKalem_Adet       CHECK (ToplamAdet > 0 AND KalanAdet >= 0)
);

/* Günlük doz saatleri ayrı tabloda (1NF: çok değerli alan yok). */
CREATE TABLE dbo.ReceteKalemSaat (
    ReceteKalemId INT     NOT NULL CONSTRAINT FK_ReceteKalemSaat_Kalem REFERENCES dbo.ReceteKalem(ReceteKalemId) ON DELETE CASCADE,
    Sira          TINYINT NOT NULL,
    Saat          TIME(0) NOT NULL,
    CONSTRAINT PK_ReceteKalemSaat PRIMARY KEY (ReceteKalemId, Sira),
    CONSTRAINT UQ_ReceteKalemSaat_Saat UNIQUE (ReceteKalemId, Saat),
    CONSTRAINT CK_ReceteKalemSaat_Sira CHECK (Sira BETWEEN 1 AND 8)
);

CREATE TABLE dbo.DozPlani (
    DozId                  BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_DozPlani PRIMARY KEY,
    ReceteKalemId          INT           NOT NULL CONSTRAINT FK_DozPlani_Kalem REFERENCES dbo.ReceteKalem(ReceteKalemId) ON DELETE CASCADE,
    OrijinalZaman          DATETIME2(0)  NOT NULL,
    PlanlananZaman         DATETIME2(0)  NOT NULL,
    GerceklesenZaman       DATETIME2(0)  NULL,
    Durum                  VARCHAR(12)   NOT NULL CONSTRAINT DF_DozPlani_Durum DEFAULT ('BEKLIYOR'),
    KaydirmaDakika         INT           NOT NULL CONSTRAINT DF_DozPlani_Kaydirma DEFAULT (0),
    UyariSayisi            TINYINT       NOT NULL CONSTRAINT DF_DozPlani_Uyari DEFAULT (0),
    IsaretleyenKullaniciId INT           NULL CONSTRAINT FK_DozPlani_Isaretleyen REFERENCES dbo.Kullanici(KullaniciId),
    GuncellemeZamani       DATETIME2(0)  NOT NULL CONSTRAINT DF_DozPlani_Guncelleme DEFAULT (SYSDATETIME()),
    CONSTRAINT UQ_DozPlani_Orijinal UNIQUE (ReceteKalemId, OrijinalZaman),
    CONSTRAINT CK_DozPlani_Durum    CHECK (Durum IN ('BEKLIYOR','ALINDI','GEC_ALINDI','KACIRILDI','ATLANDI','IPTAL')),
    CONSTRAINT CK_DozPlani_Kaydirma CHECK (KaydirmaDakika >= 0),
    CONSTRAINT CK_DozPlani_Uyari    CHECK (UyariSayisi BETWEEN 0 AND 5),
    CONSTRAINT CK_DozPlani_Gerceklesen CHECK (
        (Durum IN ('ALINDI','GEC_ALINDI') AND GerceklesenZaman IS NOT NULL)
        OR (Durum NOT IN ('ALINDI','GEC_ALINDI') AND GerceklesenZaman IS NULL))
);

/* Doz geçmişi: her saat kaydırması ayrı satır (trg_DozPlani_KaydirmaLog yazar). */
CREATE TABLE dbo.DozKaydirmaLog (
    KaydirmaId       BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_DozKaydirmaLog PRIMARY KEY,
    DozId            BIGINT        NOT NULL CONSTRAINT FK_DozKaydirmaLog_Doz REFERENCES dbo.DozPlani(DozId) ON DELETE CASCADE,
    EskiZaman        DATETIME2(0)  NOT NULL,
    YeniZaman        DATETIME2(0)  NOT NULL,
    Neden            VARCHAR(10)   NOT NULL CONSTRAINT DF_DozKaydirmaLog_Neden DEFAULT ('MANUEL'),
    KayitZamani      DATETIME2(0)  NOT NULL CONSTRAINT DF_DozKaydirmaLog_Kayit DEFAULT (SYSDATETIME()),
    CONSTRAINT CK_DozKaydirmaLog_Zaman CHECK (YeniZaman <> EskiZaman),
    CONSTRAINT CK_DozKaydirmaLog_Neden CHECK (Neden IN ('GEC_ALIM','MANUEL','SISTEM'))
);
/* ---------- Eczane, stok akışı, ayırtma ve talep (İlaçRadar entegrasyonu) ---------- */
CREATE TABLE dbo.Eczane (
    EczaneId        INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Eczane PRIMARY KEY,
    IlacRadarRefId  VARCHAR(40)    NOT NULL CONSTRAINT UQ_Eczane_RefId UNIQUE,
    Ad              NVARCHAR(120)  NOT NULL,
    Il              NVARCHAR(40)   NOT NULL,
    Ilce            NVARCHAR(60)   NOT NULL,
    Enlem           DECIMAL(9,6)   NULL,
    Boylam          DECIMAL(9,6)   NULL,
    Telefon         VARCHAR(20)    NULL,
    NobetciMi       BIT            NOT NULL CONSTRAINT DF_Eczane_Nobetci DEFAULT (0),
    GuvenSkoru      DECIMAL(3,2)   NULL,
    CONSTRAINT CK_Eczane_GuvenSkoru CHECK (GuvenSkoru IS NULL OR GuvenSkoru BETWEEN 0 AND 5),
    CONSTRAINT CK_Eczane_Konum CHECK ((Enlem IS NULL OR Enlem BETWEEN -90 AND 90) AND (Boylam IS NULL OR Boylam BETWEEN -180 AND 180))
);

CREATE TABLE dbo.IlacAyirtma (
    AyirtmaId        INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_IlacAyirtma PRIMARY KEY,
    AyirtmaKodu      VARCHAR(20)    NOT NULL CONSTRAINT UQ_IlacAyirtma_Kod UNIQUE,
    HastaId          INT            NOT NULL CONSTRAINT FK_IlacAyirtma_Hasta REFERENCES dbo.Hasta(HastaId),
    IlacId           INT            NOT NULL CONSTRAINT FK_IlacAyirtma_Ilac REFERENCES dbo.Ilac(IlacId),
    EczaneId         INT            NOT NULL CONSTRAINT FK_IlacAyirtma_Eczane REFERENCES dbo.Eczane(EczaneId),
    ReceteKalemId    INT            NULL CONSTRAINT FK_IlacAyirtma_Kalem REFERENCES dbo.ReceteKalem(ReceteKalemId),
    Adet             INT            NOT NULL CONSTRAINT DF_IlacAyirtma_Adet DEFAULT (1),
    BaslangicZamani  DATETIME2(0)   NOT NULL CONSTRAINT DF_IlacAyirtma_Baslangic DEFAULT (SYSDATETIME()),
    BitisZamani      DATETIME2(0)   NOT NULL,
    Durum            VARCHAR(15)    NOT NULL CONSTRAINT DF_IlacAyirtma_Durum DEFAULT ('BEKLIYOR'),
    CONSTRAINT CK_IlacAyirtma_Adet  CHECK (Adet > 0),
    CONSTRAINT CK_IlacAyirtma_Sure  CHECK (BitisZamani > BaslangicZamani AND DATEDIFF(MINUTE, BaslangicZamani, BitisZamani) <= 60),
    CONSTRAINT CK_IlacAyirtma_Durum CHECK (Durum IN ('BEKLIYOR','ONAYLANDI','TESLIM_EDILDI','IPTAL','SURESI_DOLDU'))
);

/* Hastanın elindeki ilaç stoğunun hareket defteri (alım / tüketim / düzeltme). */
CREATE TABLE dbo.IlacStokHareket (
    HareketId        BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_IlacStokHareket PRIMARY KEY,
    ReceteKalemId    INT            NOT NULL CONSTRAINT FK_StokHareket_Kalem REFERENCES dbo.ReceteKalem(ReceteKalemId) ON DELETE CASCADE,
    HareketTipi      VARCHAR(10)    NOT NULL,
    Miktar           DECIMAL(7,2)   NOT NULL,
    OncekiStok       DECIMAL(7,2)   NOT NULL,
    SonrakiStok      DECIMAL(7,2)   NOT NULL,
    DozId            BIGINT         NULL CONSTRAINT FK_StokHareket_Doz REFERENCES dbo.DozPlani(DozId),
    EczaneId         INT            NULL CONSTRAINT FK_StokHareket_Eczane REFERENCES dbo.Eczane(EczaneId),
    AyirtmaId        INT            NULL CONSTRAINT FK_StokHareket_Ayirtma REFERENCES dbo.IlacAyirtma(AyirtmaId),
    HareketZamani    DATETIME2(0)   NOT NULL CONSTRAINT DF_StokHareket_Zaman DEFAULT (SYSDATETIME()),
    CONSTRAINT CK_StokHareket_Tip    CHECK (HareketTipi IN ('ALIM','TUKETIM','DUZELTME','IADE')),
    CONSTRAINT CK_StokHareket_Miktar CHECK (Miktar <> 0),
    CONSTRAINT CK_StokHareket_Stok   CHECK (SonrakiStok >= 0)
);

/* Karşılanamayan ilaç talepleri: İlaçRadar'dan gelen talep haritası verisi. */
CREATE TABLE dbo.IlacTalep (
    TalepId          BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_IlacTalep PRIMARY KEY,
    IlacId           INT            NOT NULL CONSTRAINT FK_IlacTalep_Ilac REFERENCES dbo.Ilac(IlacId),
    HastaId          INT            NULL CONSTRAINT FK_IlacTalep_Hasta REFERENCES dbo.Hasta(HastaId),
    Il               NVARCHAR(40)   NOT NULL,
    Ilce             NVARCHAR(60)   NOT NULL,
    TalepZamani      DATETIME2(0)   NOT NULL CONSTRAINT DF_IlacTalep_Zaman DEFAULT (SYSDATETIME()),
    Durum            VARCHAR(15)    NOT NULL CONSTRAINT DF_IlacTalep_Durum DEFAULT ('BEKLIYOR'),
    KaynakServis     VARCHAR(20)    NOT NULL CONSTRAINT DF_IlacTalep_Kaynak DEFAULT ('ILACRADAR'),
    CONSTRAINT CK_IlacTalep_Durum CHECK (Durum IN ('BEKLIYOR','KARSILANDI','KARSILANAMADI'))
);

/* İlaçRadar "gelince haber ver": ilaç bölgede stoğa girince kullanıcıya bildirim. */
CREATE TABLE dbo.StokHaberVer (
    HaberVerId       INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_StokHaberVer PRIMARY KEY,
    KullaniciId      INT            NOT NULL CONSTRAINT FK_StokHaberVer_Kullanici REFERENCES dbo.Kullanici(KullaniciId),
    IlacId           INT            NOT NULL CONSTRAINT FK_StokHaberVer_Ilac REFERENCES dbo.Ilac(IlacId),
    Il               NVARCHAR(40)   NOT NULL,
    Ilce             NVARCHAR(60)   NULL,
    Durum            VARCHAR(10)    NOT NULL CONSTRAINT DF_StokHaberVer_Durum DEFAULT ('AKTIF'),
    OlusturmaZamani  DATETIME2(0)   NOT NULL CONSTRAINT DF_StokHaberVer_Olusturma DEFAULT (SYSDATETIME()),
    BildirimZamani   DATETIME2(0)   NULL,
    CONSTRAINT CK_StokHaberVer_Durum CHECK (Durum IN ('AKTIF','BILDIRILDI','IPTAL')),
    CONSTRAINT CK_StokHaberVer_Bildirim CHECK (
        (Durum = 'BILDIRILDI' AND BildirimZamani IS NOT NULL) OR (Durum <> 'BILDIRILDI' AND BildirimZamani IS NULL))
);
/* ---------- Çocuk aşı takvimi ---------- */
CREATE TABLE dbo.AsiTanim (
    AsiTanimId   SMALLINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_AsiTanim PRIMARY KEY,
    Kod          VARCHAR(20)    NOT NULL,
    Ad           NVARCHAR(120)  NOT NULL,
    DozSirasi    TINYINT        NOT NULL,
    OnerilenAy   SMALLINT       NOT NULL,
    ZorunluMu    BIT            NOT NULL CONSTRAINT DF_AsiTanim_Zorunlu DEFAULT (1),
    CONSTRAINT UQ_AsiTanim UNIQUE (Kod, DozSirasi),
    CONSTRAINT CK_AsiTanim_Ay   CHECK (OnerilenAy BETWEEN 0 AND 216),
    CONSTRAINT CK_AsiTanim_Sira CHECK (DozSirasi BETWEEN 1 AND 10)
);

CREATE TABLE dbo.AsiKaydi (
    AsiKaydiId       INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_AsiKaydi PRIMARY KEY,
    HastaId          INT            NOT NULL CONSTRAINT FK_AsiKaydi_Hasta REFERENCES dbo.Hasta(HastaId) ON DELETE CASCADE,
    AsiTanimId       SMALLINT       NOT NULL CONSTRAINT FK_AsiKaydi_AsiTanim REFERENCES dbo.AsiTanim(AsiTanimId),
    PlanlananTarih   DATE           NOT NULL,
    UygulananTarih   DATE           NULL,
    Durum            VARCHAR(10)    NOT NULL CONSTRAINT DF_AsiKaydi_Durum DEFAULT ('PLANLANDI'),
    UygulayanKurum   NVARCHAR(120)  NULL,
    CONSTRAINT UQ_AsiKaydi UNIQUE (HastaId, AsiTanimId),
    CONSTRAINT CK_AsiKaydi_Durum CHECK (Durum IN ('PLANLANDI','UYGULANDI','GECIKTI','ATLANDI')),
    CONSTRAINT CK_AsiKaydi_Uygulanan CHECK (
        (Durum = 'UYGULANDI' AND UygulananTarih IS NOT NULL)
        OR (Durum <> 'UYGULANDI' AND UygulananTarih IS NULL))
);

/* ---------- Vital değerler ---------- */
CREATE TABLE dbo.VitalTur (
    VitalTurId   TINYINT        NOT NULL CONSTRAINT PK_VitalTur PRIMARY KEY,
    Kod          VARCHAR(20)    NOT NULL CONSTRAINT UQ_VitalTur_Kod UNIQUE,
    Ad           NVARCHAR(60)   NOT NULL,
    Birim        NVARCHAR(20)   NOT NULL,
    KritikAlt    DECIMAL(7,2)   NOT NULL,
    KritikUst    DECIMAL(7,2)   NOT NULL,
    CONSTRAINT CK_VitalTur_Esik CHECK (KritikUst > KritikAlt)
);

CREATE TABLE dbo.VitalOlcum (
    OlcumId          BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_VitalOlcum PRIMARY KEY,
    HastaId          INT            NOT NULL CONSTRAINT FK_VitalOlcum_Hasta REFERENCES dbo.Hasta(HastaId) ON DELETE CASCADE,
    VitalTurId       TINYINT        NOT NULL CONSTRAINT FK_VitalOlcum_Tur REFERENCES dbo.VitalTur(VitalTurId),
    Deger            DECIMAL(7,2)   NOT NULL,
    OlcumZamani      DATETIME2(0)   NOT NULL CONSTRAINT DF_VitalOlcum_Zaman DEFAULT (SYSDATETIME()),
    Kaynak           VARCHAR(10)    NOT NULL CONSTRAINT DF_VitalOlcum_Kaynak DEFAULT ('MANUEL'),
    Notlar           NVARCHAR(200)  NULL,
    CONSTRAINT CK_VitalOlcum_Deger  CHECK (Deger > 0 AND Deger < 1000),
    CONSTRAINT CK_VitalOlcum_Kaynak CHECK (Kaynak IN ('MANUEL','CIHAZ'))
);

/* ---------- Bildirim, asistan ve servis denetim kaydı ---------- */
CREATE TABLE dbo.Bildirim (
    BildirimId       BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Bildirim PRIMARY KEY,
    KullaniciId      INT            NOT NULL CONSTRAINT FK_Bildirim_Kullanici REFERENCES dbo.Kullanici(KullaniciId),
    DozId            BIGINT         NULL CONSTRAINT FK_Bildirim_Doz REFERENCES dbo.DozPlani(DozId),
    AsiKaydiId       INT            NULL CONSTRAINT FK_Bildirim_AsiKaydi REFERENCES dbo.AsiKaydi(AsiKaydiId),
    Tur              VARCHAR(15)    NOT NULL,
    Kanal            VARCHAR(10)    NOT NULL CONSTRAINT DF_Bildirim_Kanal DEFAULT ('UYGULAMA'),
    Mesaj            NVARCHAR(400)  NOT NULL,
    OkunduMu         BIT            NOT NULL CONSTRAINT DF_Bildirim_Okundu DEFAULT (0),
    OlusturmaZamani  DATETIME2(0)   NOT NULL CONSTRAINT DF_Bildirim_Olusturma DEFAULT (SYSDATETIME()),
    CONSTRAINT CK_Bildirim_Tur   CHECK (Tur IN ('DOZ','GECIKME','KACIRILDI','STOK','ASI','VITAL','RAPOR','SISTEM')),
    CONSTRAINT CK_Bildirim_Kanal CHECK (Kanal IN ('UYGULAMA','SMS','EPOSTA'))
);

CREATE TABLE dbo.AsistanMesaj (
    MesajId          BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_AsistanMesaj PRIMARY KEY,
    KullaniciId      INT            NOT NULL CONSTRAINT FK_AsistanMesaj_Kullanici REFERENCES dbo.Kullanici(KullaniciId),
    IlacId           INT            NULL CONSTRAINT FK_AsistanMesaj_Ilac REFERENCES dbo.Ilac(IlacId),
    Soru             NVARCHAR(1000) NOT NULL,
    Cevap            NVARCHAR(MAX)  NOT NULL,
    OlusturmaZamani  DATETIME2(0)   NOT NULL CONSTRAINT DF_AsistanMesaj_Olusturma DEFAULT (SYSDATETIME())
);

/* Gateway ve dış servis çağrılarının denetim kaydı (SOAP/gRPC/REST). */
CREATE TABLE dbo.ServisCagriLog (
    LogId            BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_ServisCagriLog PRIMARY KEY,
    KorelasyonId     VARCHAR(64)    NOT NULL,
    Servis           VARCHAR(40)    NOT NULL,
    Islem            VARCHAR(80)    NOT NULL,
    Protokol         VARCHAR(5)     NOT NULL,
    HttpDurum        SMALLINT       NULL,
    SureMs           INT            NULL,
    KullaniciId      INT            NULL CONSTRAINT FK_ServisCagriLog_Kullanici REFERENCES dbo.Kullanici(KullaniciId),
    OlusturmaZamani  DATETIME2(3)   NOT NULL CONSTRAINT DF_ServisCagriLog_Olusturma DEFAULT (SYSDATETIME()),
    CONSTRAINT CK_ServisCagriLog_Protokol CHECK (Protokol IN ('REST','SOAP','GRPC')),
    CONSTRAINT CK_ServisCagriLog_Sure     CHECK (SureMs IS NULL OR SureMs >= 0)
);
GO

/* Bir kullanıcı en fazla bir hasta / doktor kaydına bağlanabilir; T.C. tekil (NULL hariç). */
CREATE UNIQUE NONCLUSTERED INDEX UX_Hasta_KullaniciId ON dbo.Hasta(KullaniciId) WHERE KullaniciId IS NOT NULL;
CREATE UNIQUE NONCLUSTERED INDEX UX_Hasta_TcKimlikNo  ON dbo.Hasta(TcKimlikNo)  WHERE TcKimlikNo IS NOT NULL;
CREATE UNIQUE NONCLUSTERED INDEX UX_Doktor_KullaniciId ON dbo.Doktor(KullaniciId) WHERE KullaniciId IS NOT NULL;
CREATE UNIQUE NONCLUSTERED INDEX UX_Recete_ReceteNo ON dbo.Recete(ReceteNo) WHERE ReceteNo IS NOT NULL;
GO
