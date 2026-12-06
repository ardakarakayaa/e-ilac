"""import_titck_ilac.py testleri.

  python -m unittest scripts/test_import_titck_ilac.py -v

Normalizasyon ve Excel okuma testleri veritabanı gerektirmez. Entegrasyon testi (idempotency) yalnızca
TITCK_TEST_DB ortam değişkeni bir TEST veritabanı adı ile verilirse çalışır; o veritabanına sentetik
kayıtlar yazar ve işi bitince siler. Canlı veritabanını göstermeyin.
"""
import os
import sys
import tempfile
import unittest
from datetime import date, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import import_titck_ilac as m  # noqa: E402

BASLIK_AKTIF = ["İlaç Adı", "Barkod", "ATC Kodu", "ATC Adı", "Firma Adı", "Reçete Türü", "Durumu", "Açıklama",
                "Temel İlaç Listesi Durumu", "Çocuk Temel İlaç\nListesi Durumu", "Yenidoğan\nTemel İlaç\nListesi Durumu",
                "Aktif Ürünler Listesine\nAlındığı Tarih"]
BASLIK_PASIF = ["İlaç Adı", "Barkod", "ATC Kodu", "ATC Adı", "Firma Adı", "Reçete Türü", "Durumu", "Açıklama",
                "Pasif Ürünler Listesine\nAlındığı Tarih"]


class NormalizasyonTesti(unittest.TestCase):
    def setUp(self):
        self.rapor = m.Rapor()

    def test_barkod(self):
        self.assertEqual(m.barkod_normalle(8699809018877), "8699809018877")
        self.assertEqual(m.barkod_normalle(8699809018877.0), "8699809018877")
        self.assertEqual(m.barkod_normalle(" 8699 8090 18877 "), "8699809018877")
        self.assertEqual(m.barkod_normalle("8.699809018877E+12"), "8699809018877")
        self.assertEqual(m.barkod_normalle("8699809018877.0"), "8699809018877")
        self.assertEqual(m.barkod_normalle(12345678901), "12345678901")  # 11 hane (pasif listede var)
        for gecersiz in (None, "", "ABC123456789", 1234567, 123456789012345, 8.5, True):
            self.assertIsNone(m.barkod_normalle(gecersiz), gecersiz)

    def test_atc_kodu(self):
        self.assertEqual(m.atc_kodu_normalle("c09ba03", self.rapor), "C09BA03")
        self.assertEqual(m.atc_kodu_normalle("C09AA03\nC09AA03", self.rapor), "C09AA03")
        self.assertEqual(m.atc_kodu_normalle("V06D", self.rapor), "V06D")
        self.assertIsNone(m.atc_kodu_normalle("XYZ-1", self.rapor))
        self.assertIsNone(m.atc_kodu_normalle(None, self.rapor))

    def test_atc_adi(self):
        self.assertEqual(m.atc_adi_normalle("coagulation factor ıx, ıı, vıı and x in combination", self.rapor),
                         "coagulation factor ix, ii, vii and x in combination")
        self.assertEqual(m.atc_adi_normalle("Fat/Carbohydrates, combinations", self.rapor), "fat/carbohydrates, combinations")
        self.assertEqual(m.atc_adi_normalle("  insulin   (human) ", self.rapor), "insulin (human)")

    def test_recete_ve_durum(self):
        self.assertEqual(m.recete_turu_normalle("Normal "), "NORMAL")
        self.assertEqual(m.recete_turu_normalle("NORMAL"), "NORMAL")
        self.assertEqual(m.recete_turu_normalle("Yeşil  "), "YESIL")
        self.assertEqual(m.recete_turu_normalle("Kırmızı"), "KIRMIZI")
        self.assertEqual(m.recete_turu_normalle("Turuncu"), "TURUNCU")
        self.assertEqual(m.recete_turu_normalle("Mor "), "MOR")
        self.assertIsNone(m.recete_turu_normalle("Mavi"))
        self.assertIs(m.durum_normalle("Aktif"), True)
        self.assertIs(m.durum_normalle("PASİF"), False)
        self.assertIs(m.durum_normalle("pasif"), False)
        self.assertIsNone(m.durum_normalle("belirsiz"))

    def test_tarih_ve_bayrak(self):
        self.assertEqual(m.tarih_normalle(datetime(2026, 12, 1)), date(2026, 12, 1))
        self.assertEqual(m.tarih_normalle("01.12.2026"), date(2026, 12, 1))
        self.assertIsNone(m.tarih_normalle("yok"))
        self.assertEqual(m.bayrak_normalle(2), 2)
        self.assertEqual(m.bayrak_normalle("1"), 1)
        self.assertIsNone(m.bayrak_normalle(None))

    def test_form(self):
        self.assertEqual(m.form_turet("ITOVEBI 9 MG FILM KAPLI TABLET"), "TABLET")
        self.assertEqual(m.form_turet("UROMITEXAN 600 MG.10 FILM TB."), "TABLET")
        self.assertEqual(m.form_turet("NEURICA 300 MG 56 KAPSUL"), "KAPSUL")
        self.assertEqual(m.form_turet("ALLERSET 1 MG/1 ML SURUP (200ML)"), "SURUP")
        self.assertEqual(m.form_turet("CEDAX 36 MG/ML ORAL SUS. ICIN TOZ 60 ML"), "SURUP")
        self.assertEqual(m.form_turet("ZILBRYSQ 16,6 MG ENJEKSIYONLUK COZELTI ICEREN KULLANIMA HAZIR ENJEKTOR"), "IGNE")
        self.assertEqual(m.form_turet("TARGOCID 400 MG 1 FLAKON"), "IGNE")
        self.assertEqual(m.form_turet("OFTAN 5 ML GÖZ DAMLASI"), "DAMLA")
        self.assertEqual(m.form_turet("UREDERM %20 30 GR KREM"), "KREM")
        self.assertEqual(m.form_turet("VENTOLIN INHALER"), "SPREY")
        self.assertEqual(m.form_turet("%5 DEKSTROZ PVC 50 ML(SETSIZ)"), "DIGER")

    def test_doz(self):
        r = self.rapor
        self.assertEqual(m.doz_turet("ITOVEBI 9 MG FILM KAPLI TABLET", r), "9 MG")
        self.assertEqual(m.doz_turet("AKLAV BID 200 MG/28,5 MG PEDIATRIK SUSPANSIYON", r), "200 MG/28,5 MG")
        self.assertEqual(m.doz_turet("ZILBRYSQ 16,6 MG/0,416 ML SC ENJEKTOR", r), "16,6 MG/0,416 ML")
        self.assertEqual(m.doz_turet("FORFLU 100 MG + 15 MG + 1 MG / 5 ML SURUP", r), "100 MG + 15 MG + 1 MG / 5 ML")
        self.assertEqual(m.doz_turet("DAYMOL 200/500 MG 30 EFERVESAN TABLET", r), "200/500 MG")
        self.assertEqual(m.doz_turet("UREDERM %20 200 MG 30 GR KREM", r), "%20")
        self.assertIsNone(m.doz_turet("SINORETIK FORT 30 TABLET", r))

    def test_sql_batch_ayirma(self):
        batchler = m.sql_batchleri("/* baslik */\nUSE EIlacDB;\nGO\nSELECT 1;\nGO\n-- yorum\nGO\nSELECT 2;\n")
        self.assertEqual(batchler, ["SELECT 1;", "SELECT 2;"])

    def test_sema_dosyasi_batchleri(self):
        batchler = m.sql_batchleri(m.SEMA_DOSYASI.read_text(encoding="utf-8-sig"))
        self.assertTrue(any("CREATE OR ALTER PROCEDURE dbo.sp_TitckIlacAktar" in b for b in batchler))
        self.assertFalse(any(b.upper().startswith("USE ") for b in batchler))


def excel_yaz(klasor: Path, aktif: list, pasif: list) -> Path:
    import openpyxl
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "AKTİF ÜRÜNLER LİSTESİ"
    ws.append([None, "SKRS E-REÇETE İLAÇ VE DİĞER FARMASÖTİK ÜRÜNLER LİSTESİ"])
    ws.append(["AKTİF ÜRÜNLER LİSTESİ (test)"])
    ws.append(BASLIK_AKTIF)
    for satir in aktif:
        ws.append(satir)
    ws2 = wb.create_sheet("PASİF ÜRÜNLER LİSTESİ")
    ws2.append([None, "SKRS E-REÇETE İLAÇ VE DİĞER FARMASÖTİK ÜRÜNLER LİSTESİ"])
    ws2.append(["PASİF ÜRÜNLER LİSTESİ (test)"])
    ws2.append(BASLIK_PASIF)
    for satir in pasif:
        ws2.append(satir)
    wb.create_sheet("PASİFE ALINACAK ÜRÜNLER").append(["okunmamalı"])
    yol = klasor / "test_ilac.xlsx"
    wb.save(yol)
    return yol


class ExcelOkumaTesti(unittest.TestCase):
    def test_iki_sekme_okunur_ve_normalize_edilir(self):
        aktif = [
            ["SINORETIK FORT 30 TABLET", 8699809018877, "C09BA03", "lisinopril and diuretics", "SANOFİ  SAĞLIK\nLTD.",
             "Normal ", "Aktif", "yeni", 1, 0, 0, datetime(2026, 12, 1)],
            ["ZILBRYSQ 16,6 MG/0,416 ML ENJEKTOR", 8699624950031, "C09AA03\nC09AA03", "zilucoplan", "UCB", "Mor", "Aktif",
             None, 0, 0, 0, datetime(2026, 12, 1)],
            ["GEÇERSİZ BARKOD", "abc", "A01AA01", "x", "F", "Normal", "Aktif", None, 0, 0, 0, None],
            ["BİLİNMEYEN REÇETE", 8699000000019, "A01AA01", "x", "F", "Mavi", "Aktif", None, 0, 0, 0, None],
        ]
        pasif = [
            ["ATACAND 8 MG 28 TABLET", 8699786010024, "C09CA06", "candesartan", "ASTRAZENECA", "Yeşil  ", "PASİF", None,
             datetime(2026, 11, 10)],
            ["ÇİFT BARKOD", 8699809018877, "C09BA03", "lisinopril and diuretics", "SANOFİ", "Normal", "Pasif", None,
             datetime(2026, 11, 10)],
        ]
        with tempfile.TemporaryDirectory() as klasor:
            kayitlar, rapor, baslik = m.excel_oku(excel_yaz(Path(klasor), aktif, pasif))

        self.assertEqual(baslik, "AKTİF ÜRÜNLER LİSTESİ (test)")
        self.assertEqual({k["barkod"] for k in kayitlar}, {"8699809018877", "8699624950031", "8699786010024"})
        self.assertEqual(rapor.sayac["aktif:okunan"], 4)
        self.assertEqual(rapor.sayac["aktif:reddedilen"], 2)
        self.assertEqual(rapor.sayac["pasif:okunan"], 2)
        self.assertEqual(rapor.sayac["pasif:cift_barkod"], 1)

        sinoretik = next(k for k in kayitlar if k["barkod"] == "8699809018877")
        self.assertEqual(sinoretik["firma"], "SANOFİ SAĞLIK LTD.")
        self.assertEqual(sinoretik["recete"], "NORMAL")
        self.assertTrue(sinoretik["aktif"])
        self.assertEqual(sinoretik["aktif_liste_tarihi"], date(2026, 12, 1))
        self.assertIsNone(sinoretik["pasif_liste_tarihi"])
        self.assertEqual((sinoretik["temel"], sinoretik["cocuk_temel"], sinoretik["yenidogan_temel"]), (1, 0, 0))
        self.assertEqual(next(k for k in kayitlar if k["barkod"] == "8699624950031")["atc_kodu"], "C09AA03")

        atacand = next(k for k in kayitlar if k["barkod"] == "8699786010024")
        self.assertFalse(atacand["aktif"])
        self.assertEqual(atacand["recete"], "YESIL")
        self.assertEqual(atacand["pasif_liste_tarihi"], date(2026, 11, 10))
        self.assertIsNone(atacand["temel"])

    def test_baslik_satiri_yoksa_hata(self):
        import openpyxl
        wb = openpyxl.Workbook()
        wb.active.title = "AKTİF ÜRÜNLER LİSTESİ"
        wb.active.append(["rastgele"])
        wb.create_sheet("PASİF ÜRÜNLER LİSTESİ").append(["rastgele"])
        with tempfile.TemporaryDirectory() as klasor:
            yol = Path(klasor) / "bos.xlsx"
            wb.save(yol)
            with self.assertRaises(SystemExit):
                m.excel_oku(yol)


@unittest.skipUnless(os.environ.get("TITCK_TEST_DB"), "TITCK_TEST_DB ayarlı değil (entegrasyon testi atlandı)")
class IdempotencyEntegrasyonTesti(unittest.TestCase):
    ONEK = "99900000000"

    def setUp(self):
        env = m.ortam_oku()
        env["MSSQL_DATABASE"] = os.environ["TITCK_TEST_DB"]
        self.pyodbc, self.conn = m.baglan(env)
        m.sema_uygula(self.conn)
        self.temizle()

    def tearDown(self):
        self.temizle()
        self.conn.close()

    def temizle(self):
        imlec = self.conn.cursor()
        imlec.execute("DELETE FROM dbo.Ilac WHERE Barkod LIKE ?", self.ONEK + "%")
        imlec.execute("DELETE FROM dbo.EtkenMadde WHERE Ad LIKE N'titck test etken%'")
        imlec.execute("DELETE FROM dbo.TitckIlacAktarimLog WHERE DosyaAdi = N'test.xlsx'")
        self.conn.commit()

    def kayit(self, barkod, firma="TEST FIRMA", aktif=True, atc_adi="titck test etken a"):
        return {"barkod": self.ONEK + barkod, "ilac_adi": f"TEST ILAC {barkod} 10 MG TABLET", "atc_kodu": "A01AA01",
                "atc_adi": atc_adi, "firma": firma, "recete": "NORMAL", "aktif": aktif, "form": "TABLET", "doz": "10 MG",
                "aciklama": None, "aktif_liste_tarihi": date(2026, 12, 1) if aktif else None,
                "pasif_liste_tarihi": None if aktif else date(2026, 11, 10), "temel": 1 if aktif else None,
                "cocuk_temel": 0 if aktif else None, "yenidogan_temel": 0 if aktif else None}

    def aktar(self, kayitlar):
        baslik = "AKTİF ÜRÜNLER LİSTESİ (24.11.2026-30.11.2026 arası değişiklikler işlenmiştir.)"  # toplu yükleme parametre boyutlarını sızdırmamalı
        return m.veritabanina_aktar(self.conn, self.pyodbc, kayitlar, "test.xlsx", "0" * 64, baslik, len(kayitlar), 0)

    def test_tekrar_calistirma_mukerrer_uretmez(self):
        kayitlar = [self.kayit("01"), self.kayit("02"), self.kayit("03", aktif=False, atc_adi="titck test etken b")]
        ilk = self.aktar(kayitlar)
        self.assertEqual((ilk["eklenen"], ilk["guncellenen"], ilk["yeni_etken"]), (3, 0, 2))

        ikinci = self.aktar(kayitlar)
        self.assertEqual((ikinci["eklenen"], ikinci["guncellenen"], ikinci["degismeyen"], ikinci["yeni_etken"]), (0, 0, 3, 0))
        sayi = self.conn.cursor().execute("SELECT COUNT(*) FROM dbo.Ilac WHERE Barkod LIKE ?", self.ONEK + "%").fetchone()[0]
        self.assertEqual(sayi, 3)

        # Değişen kayıt yalnızca kendisini günceller; pasif satırda boş gelen alanlar korunur.
        kayitlar[0] = self.kayit("01", firma="YENI FIRMA")
        pasife_alinan = self.kayit("02", aktif=False)
        pasife_alinan.update(doz=None, form="DIGER", atc_kodu=None, temel=None, cocuk_temel=None, yenidogan_temel=None)
        kayitlar[1] = pasife_alinan
        ucuncu = self.aktar(kayitlar)
        self.assertEqual((ucuncu["eklenen"], ucuncu["guncellenen"], ucuncu["degismeyen"]), (0, 2, 1))

        satir = self.conn.cursor().execute(
            "SELECT AktifMi, Doz, Form, AtcKodu, AktifListeTarihi, PasifListeTarihi, TemelIlacDurumu "
            "FROM dbo.Ilac WHERE Barkod = ?", self.ONEK + "02").fetchone()
        self.assertEqual(tuple(satir), (False, "10 MG", "TABLET", "A01AA01", date(2026, 12, 1), date(2026, 11, 10), 1))


if __name__ == "__main__":
    unittest.main()
