# TİTCK SKRS İlaç Listesi Aktarımı (ETL)

`scripts/sgk_ilac.xlsx` (TİTCK SKRS e-reçete ilaç listesi) dosyasındaki aktif ve pasif ürünleri `EIlacDB.dbo.Ilac` kataloğuna aktarır. Barkod tekil anahtardır; script tekrar çalıştırıldığında mükerrer kayıt üretmez.

Bu aktarım ilaç adı, barkod, ATC, firma ve reçete türünü yazar. `dbo.Prospektus` ve `dbo.ProspektusBelge` dolmaz. Kullanma Talimatı / KÜB tam metni xlsx içinde yoktur. KÜB/KT indeksi ayrıdır: `npm run db:kubkt-indeks`. İlaç ilk açılınca yalnız o ürünün KT PDF’si alınır ve `dbo.ProspektusBelge` yazılır. ADMIN yüklemesi yedek yoldur.

| Dosya | Görev |
|---|---|
| `scripts/import_titck_ilac.py` | Excel okuma, normalizasyon, staging yükleme, upsert çağrısı |
| `database/10_titck_ilac_katalogu.sql` | Şema genişletme (idempotent) + `dbo.sp_TitckIlacAktar` |
| `scripts/requirements-titck.txt` | Python bağımlılıkları (`openpyxl`, `pyodbc`) |
| `scripts/test_import_titck_ilac.py` | Birim ve (isteğe bağlı) entegrasyon testleri |

## Çalıştırma

```bash
pip install -r scripts/requirements-titck.txt          # ODBC Driver 17/18 for SQL Server de gerekir
python scripts/import_titck_ilac.py --kuru-calistir    # yalnız Excel'i doğrular, veritabanına bağlanmaz
python scripts/import_titck_ilac.py                    # şemayı uygular ve aktarır (npm run db:ilac-aktar)
python scripts/import_titck_ilac.py --dosya D:\liste.xlsx --sema-atla
```

Bağlantı bilgileri kök `.env` dosyasından veya ortam değişkenlerinden okunur (ortam değişkeni önceliklidir): `MSSQL_SERVER`, `MSSQL_DATABASE`, `MSSQL_USER`, `MSSQL_PASSWORD`. `MSSQL_USER` boşsa Windows Authentication kullanılır. İsteğe bağlı: `MSSQL_ODBC_DRIVER`, `MSSQL_ENCRYPT`, `MSSQL_TRUST_CERT`. Parola loglanmaz. Şema değişikliği gerektiğinden kullanıcı `db_owner` (veya eşdeğeri) olmalıdır; `eilac_app` yetkisi yetmez.

`db:kur` ile sıfırdan kurulumda `10_titck_ilac_katalogu.sql` da uygulanır. Mevcut veritabanında script bunu kendisi uygular (`USE` satırı atlanır, bağlantıdaki veritabanı kullanılır). Elle: `sqlcmd -S <sunucu> -d EIlacDB -I -i database\10_titck_ilac_katalogu.sql`.

## Excel → şema eşleştirmesi

Okunan sekmeler: `AKTİF ÜRÜNLER LİSTESİ`, `PASİF ÜRÜNLER LİSTESİ` (başlık 3. satır; sütunlar başlık adından bulunur). Diğer sekmeler okunmaz.

| Excel sütunu | Hedef | Normalizasyon |
|---|---|---|
| Barkod | `Ilac.Barkod` (anahtar) | int/float/bilimsel gösterim → rakam dizisi; 8-14 hane değilse satır reddedilir |
| İlaç Adı | `Ilac.Ad` | boşluk/satır sonu sadeleştirilir; 160 karakteri aşan ad kısaltılır (raporda uyarı) |
| ATC Kodu | `Ilac.AtcKodu` (yeni) | geçerli ATC biçimi; `C09AA03\nC09AA03` → `C09AA03` |
| ATC Adı | `EtkenMadde.Ad` | küçük harf, bozuk `ı/İ` düzeltilir; yoksa `Belirtilmemiş` |
| Firma Adı | `Ilac.Uretici` | `NVARCHAR(200)`'e genişletildi |
| Reçete Türü | `Ilac.ReceteTuru` | Normal/Kırmızı/Yeşil/Mor/Turuncu → `CK_Ilac_ReceteTuru` değerleri; bilinmeyen değer satırı reddeder |
| Durumu | `Ilac.AktifMi` | Aktif/Pasif (büyük-küçük harf ve Türkçe `İ` varyantları); tanınmazsa sekme durumu |
| Açıklama | `Ilac.Aciklama` (yeni) | |
| Temel / Çocuk Temel / Yenidoğan Temel İlaç Durumu | `TemelIlacDurumu`, `CocukTemelIlacDurumu`, `YenidoganTemelIlacDurumu` (yeni) | ham 0/1/2 değeri saklanır |
| Aktif/Pasif Listeye Alındığı Tarih | `AktifListeTarihi`, `PasifListeTarihi` (yeni) | |
| (Excel'de yok) | `Ilac.Form`, `Ilac.Doz` | ilaç adından türetilir; form bulunamazsa `DIGER`, doz bulunamazsa boş |

## Şema değişiklikleri (yalnız ekleme)

`dbo.Ilac`: `Uretici` 120→200; yeni sütunlar `AtcKodu`, `Aciklama`, `AktifListeTarihi`, `PasifListeTarihi`, `TemelIlacDurumu`, `CocukTemelIlacDurumu`, `YenidoganTemelIlacDurumu`, `TitckGuncellemeZamani`; `CK_Ilac_AtcKodu` ve filtreli `IX_Ilac_AtcKodu`. Yeni nesneler: `dbo.TitckIlacStaging`, `dbo.TitckIlacAktarimLog`, `dbo.sp_TitckIlacAktar`. Mevcut tablo, view, yordam ve `dw` şeması değişmez.

## Upsert kuralları

- Anahtar `Barkod`. Mevcut barkod güncellenir, yoksa eklenir. **Hiçbir ilaç silinmez**; Excel'de olmayan ilaçlara dokunulmaz (reçete ve talep kayıtları `IlacId`'ye bağlıdır).
- Yalnızca değeri değişen satır güncellenir. Aynı dosyayla ikinci çalıştırma `0 eklenen / 0 güncellenen` verir; her çalıştırma `dbo.TitckIlacAktarimLog`'a dosya SHA-256 değeriyle bir satır yazar.
- Pasif sekmede bulunmayan alanlar (`Doz`, temel ilaç bayrakları, aktif liste tarihi) ve türetilemeyen `Form` mevcut değeri ezmez.
- Barkod iki sekmede de varsa aktif sekme kazanır. `Durumu` hücresi sekme ile çelişirse `Durumu` kullanılır (raporda uyarı).
- Etken madde `ATC Adı` ile eşleşir (`UQ_EtkenMadde_Ad`). Tüm yükleme tek transaction'dır; hata olursa hiçbir değişiklik kalmaz.

## Güvenlik ve repo hijyeni

- Kimlik bilgisi koda yazılmaz; `.env` zaten git dışıdır.
- `scripts/sgk_ilac.xlsx` teslim için repodadır. `.gitignore` diğer `*.xlsx` dosyalarını yok sayar; katalog dosyası `!scripts/sgk_ilac.xlsx` ile açıktır.

## Test notları

```bash
python -m unittest scripts/test_import_titck_ilac.py -v        # birim testleri (veritabanı gerekmez)
TITCK_TEST_DB=EIlacDB_test python -m unittest scripts/test_import_titck_ilac.py -v   # + idempotency entegrasyonu
```

Entegrasyon testi **test veritabanı** ister (sentetik `99900000000*` barkodlarını yazar ve siler). Canlı geliştirme veritabanının kopyası ile denemek için:

```sql
BACKUP DATABASE EIlacDB TO DISK = N'<yol>\EIlacDB_test.bak' WITH COPY_ONLY;
RESTORE DATABASE EIlacDB_test FROM DISK = N'<yol>\EIlacDB_test.bak' WITH MOVE ... , REPLACE;
```

Manuel doğrulama: aynı komutu iki kez çalıştırın; ikinci çıktıda `Eklenen 0`, `Güncellenen 0` ve `Değişmeyen = yüklenen kayıt` görülmelidir. `SELECT COUNT(*) - COUNT(DISTINCT Barkod) FROM dbo.Ilac` sonucu 0 olmalıdır.

## Bilinen sınırlamalar

- **Demo veri barkodu:** `08_ornek_veri.sql` içindeki Glifor 1000 mg, TİTCK listesindeki gerçek barkodu `8699569090717` ile tanımlanır. Eski örnek veride kullanılan `8699536090115` barkodu TİTCK listesinde MAJEZIK ürününe aittir. Daha önce bu eski barkodla kurulmuş veritabanlarında `14_demo_barkod_duzeltme.sql`, demo reçete ve ilişkili kayıtları GLIFOR 1000 MG kaydına taşır; MAJEZIK kaydı katalogda kalır. Bu script `npm run db:guncelle` ile uygulanır.
- **Muadil sorgusu:** `EtkenMadde.Ad` tekil olduğundan aynı etken maddenin farklı ATC kodlu ürünleri (ör. tablet ve krem) aynı `EtkenMaddeId`'yi paylaşır; `fn_MuadilIlaclar` bunları muadil sayar. Kesin ATC `Ilac.AtcKodu` içindedir; fonksiyona `AtcKodu` koşulu eklenmesi ayrı bir değişikliktir.
- `Form` ve `Doz` ad üzerinden tahmin edilir (serum, beslenme ürünü, tıbbi cihaz gibi ürünler `DIGER`).
