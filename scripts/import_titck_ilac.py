#!/usr/bin/env python3
"""TİTCK SKRS e-reçete ilaç listesini (sgk_ilac.xlsx) MS SQL Server'daki EIlacDB'ye aktarır.

Akış:
  1. Excel'deki "AKTİF ÜRÜNLER LİSTESİ" ve "PASİF ÜRÜNLER LİSTESİ" sekmeleri okunur (başlık 3. satır),
     alanlar normalize edilir, geçersiz satırlar raporlanıp atlanır.
  2. database/10_titck_ilac_katalogu.sql uygulanır (idempotent: eksik sütun / tablo / yordam eklenir).
  3. Kayıtlar dbo.TitckIlacStaging'e yüklenir ve dbo.sp_TitckIlacAktar ile Barkod anahtarıyla upsert
     edilir. Tüm yükleme tek transaction'dır; hata olursa hiçbir değişiklik kalmaz.

Tekrar çalıştırmak mükerrer kayıt üretmez. Bağlantı bilgileri .env / ortam değişkenlerinden okunur
(MSSQL_SERVER, MSSQL_DATABASE, MSSQL_USER, MSSQL_PASSWORD); MSSQL_USER boşsa Windows Authentication.

Kullanım:
  python scripts/import_titck_ilac.py                      # varsayılan: scripts/sgk_ilac.xlsx
  python scripts/import_titck_ilac.py --dosya D:\\liste.xlsx
  python scripts/import_titck_ilac.py --kuru-calistir      # yalnız Excel'i doğrular, veritabanına bağlanmaz
"""
from __future__ import annotations

import argparse
import hashlib
import os
import re
import subprocess
import sys
import unicodedata
from collections import Counter
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from itertools import islice
from pathlib import Path

KOK = Path(__file__).resolve().parent.parent
SEMA_DOSYASI = KOK / "database" / "10_titck_ilac_katalogu.sql"
ADAY_DOSYALAR = [
    KOK / "scripts" / "sgk_ilac.xlsx",
    KOK / "scripts" / "sqk_ilac.xlsx",
    KOK / "sgk_ilac.xlsx",
    KOK / "sqk_ilac.xlsx",
]
GITIGNORE_KURALI = "*.xlsx"

# (sekme adı, sekmedeki satırlar için varsayılan durum). Aktif sekme önce okunur, çift barkodda o kazanır.
SEKMELER = [("AKTİF ÜRÜNLER LİSTESİ", True), ("PASİF ÜRÜNLER LİSTESİ", False)]
BASLIK_SATIRI_ARAMA_SINIRI = 10

# Hedef (Ilac / EtkenMadde) sütun uzunlukları
UZUNLUK_AD = 160
UZUNLUK_ATC_ADI = 120
UZUNLUK_FIRMA = 200
UZUNLUK_ACIKLAMA = 200
UZUNLUK_DOZ = 40

ZORUNLU_SUTUNLAR = ("ilac_adi", "barkod", "atc_kodu", "atc_adi", "firma", "recete", "durum")

RECETE_HARITASI = {
    "normal": "NORMAL",
    "kirmizi": "KIRMIZI",
    "yesil": "YESIL",
    "mor": "MOR",
    "turuncu": "TURUNCU",
    "recetesiz": "RECETESIZ",
}

# ---------------------------------------------------------------------------
# Metin normalizasyonu
# ---------------------------------------------------------------------------
_TR_KATLA = str.maketrans(
    {"İ": "i", "I": "i", "ı": "i", "Ş": "s", "ş": "s", "Ğ": "g", "ğ": "g", "Ü": "u", "ü": "u",
     "Ö": "o", "ö": "o", "Ç": "c", "ç": "c"}
)
_BOSLUK = re.compile(r"[\s\u00a0\u200b\ufeff]+")
_ATC_BICIMI = re.compile(r"[A-Z](?:\d{2}(?:[A-Z](?:[A-Z](?:\d{2})?)?)?)?")
_ATC_AYIRICI = re.compile(r"[\s,;/|]+")


def katla(metin) -> str:
    """Türkçe karakterleri ve büyük/küçük harf farkını ortadan kaldırır (karşılaştırma anahtarı)."""
    if metin is None:
        return ""
    ayrik = unicodedata.normalize("NFKD", str(metin))
    ayrik = "".join(c for c in ayrik if not unicodedata.combining(c))
    return ayrik.translate(_TR_KATLA).lower()


def anahtar(metin) -> str:
    return re.sub(r"[^a-z0-9]", "", katla(metin))


def temizle(deger) -> str | None:
    """Boşlukları (satır sonu, NBSP, art arda boşluk) tek boşluğa indirir; boşsa None döner."""
    if deger is None:
        return None
    metin = _BOSLUK.sub(" ", str(deger)).strip()
    return metin or None


def kisalt(metin: str | None, uzunluk: int, alan: str, rapor: "Rapor") -> str | None:
    if metin is None or len(metin) <= uzunluk:
        return metin
    rapor.uyari(f"{alan} {uzunluk} karaktere kısaltıldı")
    return metin[:uzunluk].rstrip()


def barkod_normalle(deger) -> str | None:
    """int / float / bilimsel gösterim / metin barkodu rakam dizisine çevirir (8-14 hane)."""
    if deger is None or isinstance(deger, bool):
        return None
    if isinstance(deger, int):
        metin = str(deger)
    elif isinstance(deger, float):
        if not deger.is_integer():
            return None
        metin = str(int(deger))
    else:
        metin = temizle(deger)
        if metin is None:
            return None
        metin = metin.replace(" ", "").replace("'", "").replace("\u2019", "")
        if re.fullmatch(r"\d+(?:[.,]\d+)?[eE]\+?\d+", metin):
            try:
                metin = str(int(Decimal(metin.replace(",", "."))))
            except (InvalidOperation, ValueError):
                return None
        elif re.fullmatch(r"\d+[.,]0+", metin):
            metin = re.split(r"[.,]", metin)[0]
    if not re.fullmatch(r"[0-9]+", metin) or not 8 <= len(metin) <= 14:
        return None
    return metin


def atc_kodu_normalle(deger, rapor: "Rapor") -> str | None:
    """'C09AA03\\nC09AA03' gibi hücrelerden geçerli ilk ATC kodunu alır."""
    metin = temizle(deger)
    if metin is None:
        return None
    adaylar = [p.upper() for p in _ATC_AYIRICI.split(metin) if p]
    gecerliler = [p for p in adaylar if _ATC_BICIMI.fullmatch(p)]
    if not gecerliler:
        rapor.uyari("geçersiz ATC kodu boş bırakıldı")
        return None
    if len(set(gecerliler)) > 1:
        rapor.uyari("hücrede birden fazla farklı ATC kodu var, ilki alındı")
    return gecerliler[0]


def atc_adi_normalle(deger, rapor: "Rapor") -> str | None:
    """ATC adları İngilizcedir; bozuk 'ı/İ' düzeltilir ve küçük harfe çevrilir (etken madde tekilliği için)."""
    metin = temizle(deger)
    if metin is None:
        return None
    metin = metin.replace("ı", "i").replace("İ", "I").lower()
    return kisalt(metin, UZUNLUK_ATC_ADI, "ATC adı", rapor)


def recete_turu_normalle(deger) -> str | None:
    return RECETE_HARITASI.get(anahtar(deger))


def durum_normalle(deger) -> bool | None:
    d = anahtar(deger)
    if d == "aktif":
        return True
    if d == "pasif":
        return False
    return None


def tarih_normalle(deger) -> date | None:
    if isinstance(deger, datetime):
        return deger.date()
    if isinstance(deger, date):
        return deger
    metin = temizle(deger)
    if metin is None:
        return None
    for bicim in ("%d.%m.%Y", "%d/%m/%Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(metin[:10], bicim).date()
        except ValueError:
            continue
    return None


def bayrak_normalle(deger) -> int | None:
    try:
        sayi = int(float(deger))
    except (TypeError, ValueError):
        return None
    return sayi if 0 <= sayi <= 255 else None


# Form, ilaç adından türetilir (Excel'de ayrı sütun yok). Öncelik sırası önemlidir.
_FORM_KURALLARI = [
    ("IGNE", re.compile(r"\bENJ|AMPUL|INFUZYON|SIRINGA")),
    ("TABLET", re.compile(r"TABLET|DRAJE|\bTB\b")),
    ("KAPSUL", re.compile(r"KAPSUL|\bKPS\b")),
    ("SURUP", re.compile(r"SURUP|SUSPANSIYON|\bSUS\b|ORAL COZELTI|ORAL SOLUSYON|ELIKSIR")),
    ("DAMLA", re.compile(r"DAMLA")),
    ("SPREY", re.compile(r"SPREY|INHALASYON|INHALER|AEROSOL")),
    ("KREM", re.compile(r"KREM|MERHEM|POMAD|\bJEL\b|LOSYON")),
    ("IGNE", re.compile(r"FLAKON|KALEM")),
]


def form_turet(ad: str) -> str:
    buyuk = katla(ad).upper()
    for form, desen in _FORM_KURALLARI:
        if desen.search(buyuk):
            return form
    return "DIGER"


_BIRIM = r"(?:MG|MCG|UG|MKG|KG|G|IU|IE|MIU|MMOL|MEQ|ML|L)"
_SAYI = r"\d+(?:[.,]\d+)?"
_DOZ_DESENI = re.compile(
    rf"(?<![A-Z0-9.,])(?:%\s?{_SAYI}|(?:{_SAYI}\s?/\s?)*{_SAYI}\s?{_BIRIM}\b(?:\s?[+/]\s?(?:{_SAYI}\s?)?{_BIRIM}\b)*)"
)


def doz_turet(ad: str, rapor: "Rapor") -> str | None:
    """Ad içindeki ilk güç ifadesini alır: '9 MG', '200 MG/28,5 MG', '%1'. Bulunamazsa None."""
    eslesme = _DOZ_DESENI.search(katla(ad).upper())
    if not eslesme:
        return None
    return kisalt(eslesme.group(0).strip(), UZUNLUK_DOZ, "doz", rapor)


# ---------------------------------------------------------------------------
# Excel okuma
# ---------------------------------------------------------------------------
@dataclass
class Rapor:
    sayac: Counter = field(default_factory=Counter)
    uyarilar: Counter = field(default_factory=Counter)
    retler: list = field(default_factory=list)  # (sekme, satır no, neden)

    def uyari(self, mesaj: str) -> None:
        self.uyarilar[mesaj] += 1

    def ret(self, sekme: str, satir_no: int, neden: str) -> None:
        self.sayac[f"{sekme}:reddedilen"] += 1
        self.retler.append((sekme, satir_no, neden))


def _baslik_haritasi(satir) -> dict | None:
    """Başlık hücrelerini mantıksal alan adlarına eşler; zorunlu sütunlar yoksa None döner."""
    harita: dict[str, int] = {}
    for sira, hucre in enumerate(satir):
        a = anahtar(hucre)
        if not a:
            continue
        if a == "ilacadi":
            harita["ilac_adi"] = sira
        elif a == "barkod":
            harita["barkod"] = sira
        elif a == "atckodu":
            harita["atc_kodu"] = sira
        elif a == "atcadi":
            harita["atc_adi"] = sira
        elif a == "firmaadi":
            harita["firma"] = sira
        elif a == "receteturu":
            harita["recete"] = sira
        elif a == "durumu":
            harita["durum"] = sira
        elif a == "aciklama":
            harita["aciklama"] = sira
        elif a.startswith("temelilac"):
            harita["temel"] = sira
        elif a.startswith("cocuktemelilac"):
            harita["cocuk_temel"] = sira
        elif a.startswith("yenidogantemelilac"):
            harita["yenidogan_temel"] = sira
        elif a.endswith("tarih") and "listesine" in a:
            harita["liste_tarihi"] = sira
    return harita if all(k in harita for k in ZORUNLU_SUTUNLAR) else None


def _sekme_bul(wb, ad: str):
    hedef = anahtar(ad)
    for ws in wb.worksheets:
        if anahtar(ws.title) == hedef:
            return ws
    raise SystemExit(f"HATA: Excel'de '{ad}' sekmesi bulunamadı. Mevcut sekmeler: {[w.title for w in wb.worksheets]}")


def _hucre(satir, harita, ad):
    sira = harita.get(ad)
    return satir[sira] if sira is not None and sira < len(satir) else None


def excel_oku(yol: Path) -> tuple[list[dict], Rapor, str | None]:
    """Aktif + pasif sekmeleri okur. Döner: (kayıtlar, rapor, liste başlığı). Barkod başına tek kayıt."""
    try:
        import openpyxl
    except ImportError:
        raise SystemExit("HATA: openpyxl yüklü değil. Çalıştırın: pip install -r scripts/requirements-titck.txt")

    rapor = Rapor()
    kayitlar: dict[str, dict] = {}
    liste_basligi = None
    wb = openpyxl.load_workbook(yol, read_only=True, data_only=True)
    try:
        for sekme_adi, varsayilan_aktif in SEKMELER:
            ws = _sekme_bul(wb, sekme_adi)
            kisa = "aktif" if varsayilan_aktif else "pasif"
            satirlar = enumerate(ws.iter_rows(values_only=True), start=1)

            harita, baslik_no, onceki = None, None, None
            for no, satir in islice(satirlar, BASLIK_SATIRI_ARAMA_SINIRI):
                harita = _baslik_haritasi(satir)
                if harita is not None:
                    baslik_no = no
                    break
                onceki = temizle(next((c for c in satir if c is not None), None)) or onceki
            if harita is None:
                raise SystemExit(f"HATA: '{sekme_adi}' sekmesinde ilk {BASLIK_SATIRI_ARAMA_SINIRI} satırda başlık satırı bulunamadı.")
            if baslik_no != 3:
                rapor.uyari(f"{sekme_adi}: başlık satırı beklenen 3. satırda değil ({baslik_no}. satırda bulundu)")
            if varsayilan_aktif:
                liste_basligi = onceki

            for no, satir in satirlar:
                if not any(c is not None and str(c).strip() for c in satir):
                    continue
                rapor.sayac[f"{kisa}:okunan"] += 1
                kayit = _satir_isle(satir, harita, varsayilan_aktif, kisa, no, rapor)
                if kayit is None:
                    continue
                if kayit["barkod"] in kayitlar:
                    rapor.sayac[f"{kisa}:cift_barkod"] += 1
                    continue  # Aktif sekme önce okunur; ilk görülen kazanır.
                kayitlar[kayit["barkod"]] = kayit
                rapor.sayac[f"{kisa}:gecerli"] += 1
    finally:
        wb.close()
    return list(kayitlar.values()), rapor, liste_basligi


def _satir_isle(satir, harita, varsayilan_aktif, kisa, no, rapor) -> dict | None:
    barkod = barkod_normalle(_hucre(satir, harita, "barkod"))
    if barkod is None:
        rapor.ret(kisa, no, f"geçersiz barkod: {_hucre(satir, harita, 'barkod')!r}")
        return None
    ad = kisalt(temizle(_hucre(satir, harita, "ilac_adi")), UZUNLUK_AD, "ilaç adı", rapor)
    if ad is None:
        rapor.ret(kisa, no, f"ilaç adı boş (barkod {barkod})")
        return None

    ham_recete = _hucre(satir, harita, "recete")
    if temizle(ham_recete) is None:
        recete = "NORMAL"
        rapor.uyari("boş reçete türü NORMAL kabul edildi")
    else:
        recete = recete_turu_normalle(ham_recete)
        if recete is None:
            rapor.ret(kisa, no, f"bilinmeyen reçete türü: {ham_recete!r} (barkod {barkod})")
            return None

    aktif = durum_normalle(_hucre(satir, harita, "durum"))
    if aktif is None:
        aktif = varsayilan_aktif
        rapor.uyari("tanınmayan 'Durumu' değeri, sekmenin durumu kullanıldı")
    elif aktif != varsayilan_aktif:
        rapor.uyari("'Durumu' sütunu sekme ile çelişiyor, 'Durumu' değeri kullanıldı")

    liste_tarihi = tarih_normalle(_hucre(satir, harita, "liste_tarihi"))
    return {
        "barkod": barkod,
        "ilac_adi": ad,
        "atc_kodu": atc_kodu_normalle(_hucre(satir, harita, "atc_kodu"), rapor),
        "atc_adi": atc_adi_normalle(_hucre(satir, harita, "atc_adi"), rapor),
        "firma": kisalt(temizle(_hucre(satir, harita, "firma")), UZUNLUK_FIRMA, "firma adı", rapor),
        "recete": recete,
        "aktif": aktif,
        "form": form_turet(ad),
        "doz": doz_turet(ad, rapor),
        "aciklama": kisalt(temizle(_hucre(satir, harita, "aciklama")), UZUNLUK_ACIKLAMA, "açıklama", rapor),
        "aktif_liste_tarihi": liste_tarihi if varsayilan_aktif else None,
        "pasif_liste_tarihi": None if varsayilan_aktif else liste_tarihi,
        "temel": bayrak_normalle(_hucre(satir, harita, "temel")),
        "cocuk_temel": bayrak_normalle(_hucre(satir, harita, "cocuk_temel")),
        "yenidogan_temel": bayrak_normalle(_hucre(satir, harita, "yenidogan_temel")),
    }


# ---------------------------------------------------------------------------
# .gitignore kontrolü
# ---------------------------------------------------------------------------
def gitignore_kontrol(dosya: Path) -> None:
    """Excel dosyası repo içindeyse git tarafından yok sayıldığından emin olur; değilse kural ekler."""
    try:
        goreli = dosya.resolve().relative_to(KOK).as_posix()
    except ValueError:
        return  # repo dışında, kontrol gerekmez

    gitignore = KOK / ".gitignore"
    try:
        takipli = subprocess.run(["git", "-C", str(KOK), "ls-files", "--error-unmatch", goreli],
                                 capture_output=True, text=True).returncode == 0
        yok_sayildi = subprocess.run(["git", "-C", str(KOK), "check-ignore", "-q", goreli],
                                     capture_output=True, text=True).returncode == 0
    except FileNotFoundError:  # git yok: .gitignore dosyasını metin olarak tara
        takipli = False
        icerik = gitignore.read_text(encoding="utf-8") if gitignore.exists() else ""
        satirlar = {s.strip() for s in icerik.splitlines()}
        yok_sayildi = bool(satirlar & {GITIGNORE_KURALI, goreli, "/" + goreli, dosya.name})

    if takipli:
        print(f"UYARI: {goreli} git'te takipli. Repodan çıkarmak için: git rm --cached \"{goreli}\"")
    if not yok_sayildi:
        icerik = gitignore.read_text(encoding="utf-8") if gitignore.exists() else ""
        ek = ("" if icerik.endswith("\n") or not icerik else "\n") + f"\n# Büyük veri dosyaları (TİTCK ilaç listesi vb.)\n{GITIGNORE_KURALI}\n"
        gitignore.write_text(icerik + ek, encoding="utf-8")
        print(f".gitignore'a '{GITIGNORE_KURALI}' kuralı eklendi ({goreli} repoya girmeyecek).")


# ---------------------------------------------------------------------------
# Ortam ve bağlantı
# ---------------------------------------------------------------------------
def ortam_oku() -> dict:
    """Kök .env dosyasını okur; süreç ortam değişkenleri .env'in önüne geçer (db-kur.mjs ile aynı kural)."""
    env: dict[str, str] = {}
    dosya = KOK / ".env"
    if dosya.exists():
        for satir in dosya.read_text(encoding="utf-8-sig").splitlines():
            m = re.match(r"^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$", satir)
            if m:
                env[m.group(1)] = re.sub(r"^([\"'])(.*)\1$", r"\2", m.group(2))
    env.update(os.environ)
    return env


def baglanti_dizesi(env: dict, pyodbc) -> str:
    surucu = env.get("MSSQL_ODBC_DRIVER")
    if not surucu:
        kurulu = pyodbc.drivers()
        surucu = next((s for s in ("ODBC Driver 18 for SQL Server", "ODBC Driver 17 for SQL Server") if s in kurulu), None)
        if surucu is None:
            raise SystemExit("HATA: ODBC Driver 17/18 for SQL Server bulunamadı. MSSQL_ODBC_DRIVER ile sürücü adını verin.")
    parcalar = [
        f"DRIVER={{{surucu}}}",
        f"SERVER={env.get('MSSQL_SERVER') or 'localhost'}",
        f"DATABASE={env.get('MSSQL_DATABASE') or 'EIlacDB'}",
        f"Encrypt={env.get('MSSQL_ENCRYPT') or 'yes'}",
        # Yerel geliştirme (sqlcmd -C ile aynı): kendinden imzalı sertifikaya izin verilir.
        f"TrustServerCertificate={env.get('MSSQL_TRUST_CERT') or 'yes'}",
        "APP=import_titck_ilac",
    ]
    if env.get("MSSQL_USER"):
        parola = (env.get("MSSQL_PASSWORD") or "").replace("}", "}}")
        parcalar += [f"UID={env['MSSQL_USER']}", f"PWD={{{parola}}}"]
    else:
        parcalar.append("Trusted_Connection=yes")
    return ";".join(parcalar)


def baglan(env: dict):
    try:
        import pyodbc
    except ImportError:
        raise SystemExit("HATA: pyodbc yüklü değil. Çalıştırın: pip install -r scripts/requirements-titck.txt")
    return pyodbc, pyodbc.connect(baglanti_dizesi(env, pyodbc), autocommit=False, timeout=15)


# ---------------------------------------------------------------------------
# Veritabanı
# ---------------------------------------------------------------------------
_GO = re.compile(r"^\s*GO\s*$", re.IGNORECASE | re.MULTILINE)
_USE = re.compile(r"^\s*USE\s+\[?\w+\]?\s*;?\s*$", re.IGNORECASE | re.MULTILINE)


def sql_batchleri(metin: str) -> list[str]:
    """GO ile batch'lere böler; USE satırlarını atar (veritabanını bağlantı belirler)."""
    sonuc = []
    for batch in _GO.split(metin):
        batch = _USE.sub("", batch).strip()
        kodsuz = re.sub(r"/\*.*?\*/", "", batch, flags=re.DOTALL)
        kodsuz = re.sub(r"--.*", "", kodsuz).strip()
        if kodsuz:
            sonuc.append(batch)
    return sonuc


def sema_uygula(conn) -> None:
    """10_titck_ilac_katalogu.sql'i uygular (idempotent). DDL için autocommit açılır."""
    batchler = sql_batchleri(SEMA_DOSYASI.read_text(encoding="utf-8-sig"))
    conn.autocommit = True
    try:
        imlec = conn.cursor()
        for batch in batchler:
            imlec.execute(batch)
    finally:
        conn.autocommit = False


def sema_hazir_mi(conn) -> bool:
    satir = conn.cursor().execute(
        "SELECT CASE WHEN OBJECT_ID('dbo.sp_TitckIlacAktar','P') IS NOT NULL "
        "AND OBJECT_ID('dbo.TitckIlacStaging','U') IS NOT NULL "
        "AND COL_LENGTH('dbo.Ilac','AtcKodu') IS NOT NULL THEN 1 ELSE 0 END"
    ).fetchone()
    return bool(satir[0])


_STAGING_EKLE = (
    "INSERT INTO dbo.TitckIlacStaging (Barkod, IlacAd, AtcKodu, AtcAdi, FirmaAdi, ReceteTuru, AktifMi, Form, Doz, "
    "Aciklama, AktifListeTarihi, PasifListeTarihi, TemelIlacDurumu, CocukTemelIlacDurumu, YenidoganTemelIlacDurumu) "
    "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)"
)

_AKTAR = (
    "SET NOCOUNT ON; DECLARE @y INT, @e INT, @g INT, @d INT; "
    "EXEC dbo.sp_TitckIlacAktar @DosyaAdi = ?, @DosyaSha256 = ?, @ListeBasligi = ?, @OkunanSatir = ?, "
    "@ReddedilenSatir = ?, @YeniEtkenMadde = @y OUTPUT, @Eklenen = @e OUTPUT, @Guncellenen = @g OUTPUT, "
    "@Degismeyen = @d OUTPUT; SELECT @y, @e, @g, @d;"
)


def dosya_sha256(yol: Path) -> str:
    h = hashlib.sha256()
    with yol.open("rb") as f:
        for blok in iter(lambda: f.read(1024 * 1024), b""):
            h.update(blok)
    return h.hexdigest()


def veritabanina_aktar(conn, pyodbc, kayitlar: list[dict], dosya_adi: str, sha256: str,
                       liste_basligi: str | None, okunan: int, reddedilen: int) -> dict:
    """Staging'i yükler, sp_TitckIlacAktar'ı çalıştırır. Tek transaction: hata olursa geri alınır."""
    satirlar = [
        (k["barkod"], k["ilac_adi"], k["atc_kodu"], k["atc_adi"], k["firma"], k["recete"], 1 if k["aktif"] else 0,
         k["form"], k["doz"], k["aciklama"], k["aktif_liste_tarihi"], k["pasif_liste_tarihi"],
         k["temel"], k["cocuk_temel"], k["yenidogan_temel"])
        for k in kayitlar
    ]
    try:
        conn.cursor().execute("DELETE FROM dbo.TitckIlacStaging")
        # setinputsizes imleçte kalıcıdır: toplu yükleme için ayrı imleç, sonraki sorgular için yenisi kullanılır.
        yukleme = conn.cursor()
        yukleme.fast_executemany = True
        yukleme.setinputsizes([
            (pyodbc.SQL_VARCHAR, 14, 0), (pyodbc.SQL_WVARCHAR, UZUNLUK_AD, 0), (pyodbc.SQL_VARCHAR, 10, 0),
            (pyodbc.SQL_WVARCHAR, UZUNLUK_ATC_ADI, 0), (pyodbc.SQL_WVARCHAR, UZUNLUK_FIRMA, 0),
            (pyodbc.SQL_VARCHAR, 10, 0), (pyodbc.SQL_BIT, 0, 0), (pyodbc.SQL_VARCHAR, 20, 0),
            (pyodbc.SQL_WVARCHAR, UZUNLUK_DOZ, 0), (pyodbc.SQL_WVARCHAR, UZUNLUK_ACIKLAMA, 0),
            (pyodbc.SQL_TYPE_DATE, 0, 0), (pyodbc.SQL_TYPE_DATE, 0, 0),
            (pyodbc.SQL_TINYINT, 0, 0), (pyodbc.SQL_TINYINT, 0, 0), (pyodbc.SQL_TINYINT, 0, 0),
        ])
        yukleme.executemany(_STAGING_EKLE, satirlar)
        yukleme.close()

        imlec = conn.cursor()
        imlec.execute(_AKTAR, (dosya_adi, sha256, liste_basligi, okunan, reddedilen))
        while imlec.description is None and imlec.nextset():
            pass
        yeni_etken, eklenen, guncellenen, degismeyen = imlec.fetchone()
        while imlec.nextset():
            pass

        imlec.execute("DELETE FROM dbo.TitckIlacStaging")
        conn.commit()
    except BaseException:
        conn.rollback()
        raise
    return {"yeni_etken": yeni_etken, "eklenen": eklenen, "guncellenen": guncellenen, "degismeyen": degismeyen}


def ad_degisecekler(conn, kayitlar: list[dict]) -> list[tuple[str, str, str]]:
    """Veritabanında aynı barkodla kayıtlı ama adı Excel'dekinden farklı olan ilaçlar (barkod, mevcut ad, yeni ad).
    Barkod tekil anahtar olduğundan bu kayıtların adı / etken maddesi Excel'e göre güncellenir."""
    yeni = {k["barkod"]: k["ilac_adi"] for k in kayitlar}
    return [(b, ad, yeni[b]) for b, ad in conn.cursor().execute("SELECT Barkod, Ad FROM dbo.Ilac")
            if b in yeni and anahtar(ad) != anahtar(yeni[b])]


def katalog_ozeti(conn) -> dict:
    satir = conn.cursor().execute(
        "SELECT COUNT(*), SUM(CASE WHEN AktifMi = 1 THEN 1 ELSE 0 END), "
        "(SELECT COUNT(*) FROM dbo.EtkenMadde) FROM dbo.Ilac"
    ).fetchone()
    return {"ilac": satir[0], "aktif": satir[1] or 0, "pasif": satir[0] - (satir[1] or 0), "etken": satir[2]}


# ---------------------------------------------------------------------------
# Komut satırı
# ---------------------------------------------------------------------------
def excel_raporu_yazdir(kayitlar, rapor: Rapor, liste_basligi) -> None:
    print("\n=== Excel okuma özeti")
    if liste_basligi:
        print(f"Liste: {liste_basligi}")
    for kisa in ("aktif", "pasif"):
        print(f"  {kisa:6}: okunan {rapor.sayac[kisa + ':okunan']:>6}, geçerli {rapor.sayac[kisa + ':gecerli']:>6}, "
              f"reddedilen {rapor.sayac[kisa + ':reddedilen']:>3}, çift barkod {rapor.sayac[kisa + ':cift_barkod']:>3}")
    form_dagilimi = Counter(k["form"] for k in kayitlar)
    print("  Form dağılımı:", ", ".join(f"{f}={n}" for f, n in form_dagilimi.most_common()))
    print(f"  Doz çıkarılan: {sum(1 for k in kayitlar if k['doz'])}/{len(kayitlar)}")
    for mesaj, adet in rapor.uyarilar.most_common():
        print(f"  Uyarı ({adet}): {mesaj}")
    for sekme, no, neden in rapor.retler[:20]:
        print(f"  RED [{sekme} satır {no}]: {neden}")
    if len(rapor.retler) > 20:
        print(f"  ... ve {len(rapor.retler) - 20} reddedilen satır daha")


def dosya_bul(arguman: str | None) -> Path:
    if arguman:
        yol = Path(arguman).expanduser()
        if not yol.is_absolute():
            yol = Path.cwd() / yol
        if not yol.is_file():
            raise SystemExit(f"HATA: Excel dosyası bulunamadı: {yol}")
        return yol
    for aday in ADAY_DOSYALAR:
        if aday.is_file():
            return aday
    raise SystemExit("HATA: Excel dosyası bulunamadı. --dosya ile yolu verin (varsayılan: scripts/sgk_ilac.xlsx).")


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="TİTCK SKRS ilaç listesini EIlacDB'ye aktarır (idempotent upsert).")
    ap.add_argument("--dosya", help="Excel yolu (varsayılan: scripts/sgk_ilac.xlsx)")
    ap.add_argument("--kuru-calistir", action="store_true", help="Yalnız Excel'i okuyup doğrular; veritabanına bağlanmaz")
    ap.add_argument("--sema-atla", action="store_true", help="10_titck_ilac_katalogu.sql uygulanmaz (şema hazır varsayılır)")
    args = ap.parse_args(argv)

    for akim in (sys.stdout, sys.stderr):
        try:
            akim.reconfigure(encoding="utf-8")
        except (AttributeError, ValueError):
            pass

    dosya = dosya_bul(args.dosya)
    gitignore_kontrol(dosya)
    print(f"Kaynak: {dosya}")
    kayitlar, rapor, liste_basligi = excel_oku(dosya)
    excel_raporu_yazdir(kayitlar, rapor, liste_basligi)
    if not kayitlar:
        print("HATA: Aktarılacak geçerli kayıt yok.", file=sys.stderr)
        return 1
    if args.kuru_calistir:
        print("\nKuru çalıştırma: veritabanına bağlanılmadı, değişiklik yapılmadı.")
        return 0

    env = ortam_oku()
    reddedilen = sum(rapor.sayac[f"{k}:reddedilen"] for k in ("aktif", "pasif"))
    okunan = sum(rapor.sayac[f"{k}:okunan"] for k in ("aktif", "pasif"))
    hedef = f"{env.get('MSSQL_SERVER') or 'localhost'} / {env.get('MSSQL_DATABASE') or 'EIlacDB'}"
    try:
        pyodbc, conn = baglan(env)
    except Exception as hata:  # pyodbc.Error; parola mesaja girmez
        print(f"HATA: SQL Server'a bağlanılamadı ({hedef}): {hata}", file=sys.stderr)
        return 2
    try:
        print(f"\nHedef: {hedef}")
        if not args.sema_atla:
            sema_uygula(conn)
            print("Şema: database/10_titck_ilac_katalogu.sql uygulandı (idempotent).")
        elif not sema_hazir_mi(conn):
            print("HATA: Şema hazır değil; --sema-atla olmadan çalıştırın.", file=sys.stderr)
            return 2
        degisecekler = ad_degisecekler(conn, kayitlar)
        if degisecekler:
            print(f"\nUYARI: {len(degisecekler)} mevcut ilacın adı aynı barkodla Excel'deki adla değiştirilecek:")
            for barkod, eski, yeni in degisecekler[:10]:
                print(f"  {barkod}: {eski!r} -> {yeni!r}")
            if len(degisecekler) > 10:
                print(f"  ... ve {len(degisecekler) - 10} kayıt daha")
        sonuc = veritabanina_aktar(conn, pyodbc, kayitlar, dosya.name, dosya_sha256(dosya), liste_basligi, okunan, reddedilen)
        ozet = katalog_ozeti(conn)
    except Exception as hata:
        print(f"HATA: Aktarım başarısız, değişiklikler geri alındı: {hata}", file=sys.stderr)
        return 2
    finally:
        conn.close()

    print("\n=== Aktarım sonucu")
    print(f"  Yeni etken madde : {sonuc['yeni_etken']}")
    print(f"  Eklenen ilaç     : {sonuc['eklenen']}")
    print(f"  Güncellenen ilaç : {sonuc['guncellenen']}")
    print(f"  Değişmeyen ilaç  : {sonuc['degismeyen']}")
    print(f"  dbo.Ilac toplam  : {ozet['ilac']} (aktif {ozet['aktif']}, pasif {ozet['pasif']}), etken madde {ozet['etken']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
