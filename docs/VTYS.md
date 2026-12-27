# VTYS teslim notları (MS SQL Server)

Bu dosya dersin MSSQL listesini e-İlaç üzerinde nereye bağladığımızı özetler.

## Şema ve ER

- Operasyonel model: `database/01_tablolar.sql` (6'dan fazla tablo).
- SSMS diyagramı: sunucuda `dbo.sysdiagrams` / `ER_Diyagrami`.
- Repo yedeği: `database/er/ER_Diyagrami.bin`. `npm run db:kur` ve `npm run db:guncelle` bunu geri yükler.
- SSMS: Databases → EIlacDB → Database Diagrams → `ER_Diyagrami`.

## Veri ambarı

Boyutlar (`database/06_veri_ambari.sql` + `database/24_ambar_vital_boyut.sql`):

1. `dw.DimTarih`
2. `dw.DimHasta`
3. `dw.DimIlac`
4. `dw.DimBolge`
5. `dw.DimVital`

Olgu tabloları: `FactDozUyum`, `FactAsiTakip`, `FactIlacTalep`, `FactVitalOlcum`.
ETL: `dw.sp_EtlCalistir`. Staging: `stg` şeması (SSIS paketleri).

## SSIS (5 paket)

Üretim: `npm run ssis:uret`  
Çalıştırma: `npm run ssis:calistir` (DTExec)

Betikler SQL sunucusunu kök `.env` içindeki `MSSQL_SERVER` değerinden okur (`.env` yoksa `localhost`). `npm run ssis:calistir` önce paketleri o makinenin klasörüne ve `MSSQL_SERVER` değerine göre üretir; paket 04 CSV yolunu, paket 05 alt paket yollarını çalışma anında o `ssis` dizinine ayarlar. Visual Studio için `ssis/EIlacSSIS.dtproj` vardır; başka makinede önce `npm run ssis:uret`. SSIS paketleri Windows kimliği (`Integrated Security`) kullanır.

| Paket | Tür |
|---|---|
| `ssis/01_ExecuteSQL_DimTarih.dtsx` | Execute SQL Task |
| `ssis/02_DataFlow_DimIlac.dtsx` | OLE DB kaynak → hedef veri akışı |
| `ssis/03_Sequence_FactTalep.dtsx` | Sequence Container + talep veri akışı |
| `ssis/04_ForeachLoop_CsvDoz.dtsx` | Foreach Loop File Enumerator + CSV yaz/oku |
| `ssis/05_Master_Sequence.dtsx` | Sequence Container + Execute Package |

Paket 04 doz satırlarını `ssis/veri/doz-kaynak.csv` dosyasına yazar, Foreach Loop ile CSV dosyalarını okuyup `stg.DozKaynak` tablosuna yükler.

Bu makinedeki SSIS çalışma zamanı Lookup ve Conditional Split dönüşümlerini Standard sürüm istediği için paketler bu dönüşümleri kullanmaz. Boyut anahtarları kaynak SQL'de çözülür.

## SSAS çok boyutlu küp

Küp adı: `EIlacOLAP` / `EIlac`.

Boyutlar: DimTarih, DimHasta, DimIlac, DimBolge, DimVital.  
Toplam ölçüler: PlanlananDoz, ZamanindaAlinan, GecAlinan, Kacirilan, ToplamGecikmeDk, TalepSayisi, KarsilanmayanSayisi, OlcumSayisi, KritikSayisi.  
Hesaplanan ölçüler: UyumOrani, GecikmeOrtalamasi, KritikOlcumOrani, KarsilanmamaOrani.

Visual Studio projesi: `ssas/EIlacOLAP.sln`. Küp C# AMO ile kurulduğu için dosyalar XMLA dışa aktarımdır. Visual Studio'da Analysis Services → Import from Server (Database) ile `EIlacOLAP` alınabilir; `npm run ssas:kur` aynı dosyaları yeniler.

SSAS varsayılan kurulumu Tabular ise bir kez yönetici olarak:

```powershell
powershell -File scripts/vtys/SsasModMultidimensional.ps1
```

Sonra:

```powershell
npm run ssas:kur
```

`ssas:kur` küp veri kaynağını aynı `MSSQL_SERVER` ile kurar ve `ssas/` altındaki Visual Studio dosyalarını yeniler.

Küp MOLAP'tır; `npm run ssas:kur` küpü işler. Ambar yenilenince küp yeniden işlenmelidir.

## Ön yüz

- `GET /api/raporlar/kpi` veri ambarı panosu
- `GET /api/raporlar/olap` SSAS küpü (ADMIN, DOKTOR)
- SQL yolu: bağlı sunucu `EILAC_SSAS` + `dbo.sp_OlapKupuOku` (yıl, vital, bölge). Windows kimliğiyle SSMS/`sqlcmd -E` bu yordamı çalıştırır.
- Uygulama `eilac_app` SQL login olduğu için SSAS Windows oturumu açılamaz; takip servisi aynı küpü yerel Adomd (`scripts/vtys/OlapSorgu.ps1`) ile okur
- Raporlar ekranındaki **SSAS küpü** kartı bu ucu kullanır

## Doğrulama

```bash
npm run db:dogrula
npm run ssis:uret
npm run ssis:calistir
npm run ssas:kur
```

`09_dogrulama.sql` 5 boyutu ve ER diyagramını kontrol eder. `db:kur` veritabanını siler; mevcut kurulumda `db:guncelle` kullanın. `db:guncelle` `29_ilac_sil.sql` dahil güncel şema scriptlerini uygular.

## Teslim bağlantıları

- GitHub: https://github.com/ardakarakayaa/e-ilac (herkese açık)
- Trello: https://trello.com/b/tsU56zwH (herkese açık)
- Sunum: `teslim/e-ilac-sunum.pptx`
