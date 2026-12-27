$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$sablonAday = @(
  $env:VTYS_SABLON,
  'C:\Users\Arda\Desktop\Arda\Yazılım Mühendisliği\3. Sınıf\Veritabanı Yönetim Sistemleri\Proje_Sunum_Şablonu.pptx'
) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $sablonAday) { throw 'VTYS sunum şablonu bulunamadı. VTYS_SABLON ortam değişkenine yolu yazın.' }

$cikti = Join-Path $PSScriptRoot 'e-ilac-sunum.pptx'
$gorselKlasor = Join-Path $PSScriptRoot 'gorseller'
$yildiz = Join-Path $gorselKlasor 'yildiz-sema.png'
$grafikPng = Join-Path $gorselKlasor 'doz-grafik.png'
$erPng = Join-Path $gorselKlasor 'er-sema.png'
$kisitPng = Join-Path $gorselKlasor 'kisit-grafik.png'
$anaSayfa = Join-Path $gorselKlasor 'ana-sayfa.png'

foreach ($betik in @('yildiz-sema.ps1', 'doz-grafik.ps1', 'er-sema.ps1', 'kisit-grafik.ps1')) {
  powershell -NoProfile -File (Join-Path $gorselKlasor $betik) | Out-Host
}
foreach ($gorsel in @($yildiz, $grafikPng, $erPng, $kisitPng, $anaSayfa)) {
  if (-not (Test-Path $gorsel)) { throw "Görsel yok: $gorsel" }
}

$ppt = $null
try { $ppt = [Runtime.InteropServices.Marshal]::GetActiveObject('PowerPoint.Application') } catch {}
if ($ppt) {
  foreach ($p in @($ppt.Presentations)) {
    if ($p.FullName -eq $cikti) { $p.Saved = $true; $p.Close() }
  }
}

if (Test-Path $cikti) { Remove-Item $cikti -Force }
Copy-Item -LiteralPath $sablonAday -Destination $cikti -Force

function Get-Layout($sunum, [string]$ad) {
  foreach ($l in $sunum.SlideMaster.CustomLayouts) {
    if ($l.Name -eq $ad) { return $l }
  }
  throw "Yerleşim yok: $ad"
}

function Get-ShapeByPlaceholder($slide, [int]$tip) {
  foreach ($sh in $slide.Shapes) {
    try {
      if ($sh.PlaceholderFormat.Type -eq $tip) { return $sh }
    } catch {}
  }
  return $null
}

function Get-ContentShapes($slide) {
  $liste = @()
  foreach ($sh in $slide.Shapes) {
    try {
      if ($sh.PlaceholderFormat.Type -eq 7 -or $sh.PlaceholderFormat.Type -eq 2) { $liste += $sh }
    } catch {}
  }
  return @($liste | Sort-Object Left)
}

function Set-ShapeText($shape, [string]$metin) {
  if (-not $shape) { return }
  $shape.TextFrame.TextRange.Text = $metin
}

function Add-TitleOnly($sunum, [string]$baslik) {
  $s = $sunum.Slides.AddSlide($sunum.Slides.Count + 1, (Get-Layout $sunum 'Yalnızca Başlık'))
  Set-ShapeText $s.Shapes.Title $baslik
  return $s
}

function Add-TitleContent($sunum, [string]$baslik, [string[]]$maddeler, [int]$punto = 18) {
  $layout = Get-Layout $sunum 'Başlık ve İçerik'
  $s = $sunum.Slides.AddSlide($sunum.Slides.Count + 1, $layout)
  Set-ShapeText $s.Shapes.Title $baslik
  $govde = Get-ShapeByPlaceholder $s 7
  if (-not $govde) { $govde = Get-ShapeByPlaceholder $s 2 }
  $govde.TextFrame.TextRange.Text = ($maddeler -join "`r")
  $govde.TextFrame.TextRange.Font.Size = $punto
  return $s
}

function Add-Section($sunum, [string]$baslik, [string]$alt) {
  $layout = Get-Layout $sunum 'Bölüm Üst Bilgisi'
  $s = $sunum.Slides.AddSlide($sunum.Slides.Count + 1, $layout)
  Set-ShapeText $s.Shapes.Title $baslik
  $govde = Get-ShapeByPlaceholder $s 2
  if ($govde) {
    Set-ShapeText $govde $alt
    $govde.TextFrame.TextRange.Font.Size = 20
  }
  return $s
}

function Add-Caption($slide, [string]$metin, [double]$sol, [double]$ust, [double]$genislik) {
  $kutu = $slide.Shapes.AddTextbox(1, $sol, $ust, $genislik, 20)
  $kutu.TextFrame.WordWrap = -1
  $kutu.TextFrame.TextRange.Text = $metin
  $kutu.TextFrame.TextRange.Font.Size = 12
  $kutu.TextFrame.TextRange.Font.Italic = -1
  $kutu.TextFrame.TextRange.Font.Color.RGB = 60 + (60 * 256) + (60 * 65536)
  return $kutu
}

function Add-BodyBox($slide, [string]$metin, [double]$sol, [double]$ust, [double]$genislik, [double]$yukseklik, [int]$punto) {
  $kutu = $slide.Shapes.AddTextbox(1, $sol, $ust, $genislik, $yukseklik)
  $kutu.TextFrame.WordWrap = -1
  $kutu.TextFrame.TextRange.Text = $metin
  $kutu.TextFrame.TextRange.Font.Size = $punto
  $kutu.TextFrame.TextRange.Font.Name = 'Calibri'
  return $kutu
}

function Set-Cell($hucre, [string]$metin, [int]$punto, [bool]$kalin, [bool]$baslikSatiri) {
  $tr = $hucre.Shape.TextFrame.TextRange
  $tr.Text = $metin
  $tr.Font.Size = $punto
  $tr.Font.Name = 'Calibri'
  $tr.Font.Bold = $(if ($kalin) { -1 } else { 0 })
  $hucre.Shape.TextFrame.MarginLeft = 6
  $hucre.Shape.TextFrame.MarginRight = 6
  $hucre.Shape.TextFrame.MarginTop = 3
  $hucre.Shape.TextFrame.MarginBottom = 3
  if ($baslikSatiri) {
    $hucre.Shape.Fill.ForeColor.RGB = 15 + (76 * 256) + (117 * 65536)
    $tr.Font.Color.RGB = 16777215
  } else {
    $tr.Font.Color.RGB = 30 + (30 * 256) + (30 * 65536)
  }
}

function Add-Table($slide, [object[][]]$satirlar, [double]$sol, [double]$ust, [double]$genislik, [double]$yukseklik, [int]$punto, [double[]]$oranlar) {
  $satirAdet = $satirlar.Count
  $kolonAdet = $satirlar[0].Count
  $shape = $slide.Shapes.AddTable($satirAdet, $kolonAdet, $sol, $ust, $genislik, $yukseklik)
  $tablo = $shape.Table
  if ($oranlar -and $oranlar.Count -eq $kolonAdet) {
    $toplam = ($oranlar | Measure-Object -Sum).Sum
    for ($c = 1; $c -le $kolonAdet; $c++) {
      $tablo.Columns.Item($c).Width = $genislik * ($oranlar[$c - 1] / $toplam)
    }
  }
  $satirYuk = [Math]::Min(30, [Math]::Max(22, [int]($yukseklik / $satirAdet)))
  for ($r = 1; $r -le $satirAdet; $r++) {
    $baslikSatiri = ($r -eq 1)
    $tablo.Rows.Item($r).Height = $satirYuk
    for ($c = 1; $c -le $kolonAdet; $c++) {
      Set-Cell $tablo.Cell($r, $c) ([string]$satirlar[$r - 1][$c - 1]) $punto $baslikSatiri $baslikSatiri
    }
  }
  return $shape
}

function Add-HyperlinkToText($shape, [string]$aranan, [string]$adres) {
  $tr = $shape.TextFrame.TextRange
  $bas = $tr.Text.IndexOf($aranan)
  if ($bas -lt 0) { return }
  $parca = $tr.Characters($bas + 1, $aranan.Length)
  $parca.ActionSettings.Item(1).Hyperlink.Address = $adres
  $parca.Font.Underline = -1
}

if (-not $ppt) { $ppt = New-Object -ComObject PowerPoint.Application }
$ppt.Visible = -1
$sunum = $ppt.Presentations.Open($cikti, $false, $false, $true)

while ($sunum.Slides.Count -gt 1) { $sunum.Slides.Item(2).Delete() }

$kapak = $sunum.Slides.Item(1)
Set-ShapeText $kapak.Shapes.Title 'e-İlaç'
$alt = Get-ShapeByPlaceholder $kapak 4
if (-not $alt) { $alt = $kapak.Shapes.Placeholders.Item(2) }
Set-ShapeText $alt @"
YZM 3101 - Veritabanı Yönetim Sistemleri
Arda Karakaya (2528002003), Burak Arıkan (2628002010)
Didem Deniz Demiralp (242802044), Osman Avcı (242802032), Nilay Sıla Kuku (242802012)
Danışman: Doç. Dr. Yusuf ÖZÇEVİK
Hasan Ferdi Turgutlu Teknoloji Fakültesi, Yazılım Mühendisliği
2026
"@

$icindekiler = $sunum.Slides.AddSlide($sunum.Slides.Count + 1, (Get-Layout $sunum 'İki İçerik'))
Set-ShapeText $icindekiler.Shapes.Title 'İçindekiler'
$kolonlar = Get-ContentShapes $icindekiler
$kolonlar[0].TextFrame.TextRange.Text = @(
  'Proje tanımı',
  'İki projenin birleşimi',
  'Ekip ve görev dağılımı',
  'Varlıklar ve ilişkiler',
  'Veri bütünlüğü',
  'Sorgu performansı',
  'Programlanabilir nesneler',
  'Yetkilendirme ve maskeleme'
) -join "`r"
$kolonlar[1].TextFrame.TextRange.Text = @(
  'Yıldız şema',
  'ETL ve SSIS paketleri',
  'Boyutlar ve ölçüler',
  'MDX ile küp analizi',
  'Küp sonuçları',
  'Küpün web projesine bağlanması',
  'İsterlerin karşılanması',
  'Kaynakça'
) -join "`r"
$kolonlar[0].TextFrame.TextRange.Font.Size = 18
$kolonlar[1].TextFrame.TextRange.Font.Size = 18

$tanim = Add-TitleOnly $sunum 'Proje tanımı'
[void](Add-BodyBox $tanim @"
e-İlaç; ilaç dozlarını, raporlu ilaçları, aşıları ve vital ölçümleri izler.

Doz geciktiğinde sonraki dozlar MinDozAraligiDk ile kaydırılır; hasta ve yakınına bildirim yazılır.

İşlemsel veri EIlacDB içinde 37 dbo tablosunda tutulur. ETL, stg ve dw şemalarını doldurur; SSAS küpü bu ambardan işlenir.

Teknolojiler: MS SQL Server 2022, SSIS, SSAS, Spring Boot, Node.js, Vue.js.
"@ 66 118 560 300 18)
[void]$tanim.Shapes.AddPicture($anaSayfa, $false, $true, 688, 108, 210, 360)
[void](Add-Caption $tanim 'Figür 1. Uygulamanın ana sayfası (örnek veri, giriş yapılmadan)' 66 478 620)

$birlesim = Add-TitleOnly $sunum 'İki projenin birleşimi'
$birlesimSatir = @(
  @('Konu', 'e-İlaç', 'İlaçRadar'),
  @('Amaç', 'Doz, rapor, aşı ve vital takibi', 'Eczanede ilaç bulma ve ayırtma'),
  @('Geliştiren', 'Arda, Osman, Nilay Sıla, Didem', 'Burak Arıkan'),
  @('Protokol', 'gRPC ve REST', 'SOAP/WSDL ve REST'),
  @('Başlıca tablolar', 'Recete, DozPlani, VitalOlcum', 'Eczane, IlacAyirtma, IlacTalep'),
  @('Veri ambarı', 'FactDozUyum, FactVitalOlcum, FactAsiTakip', 'FactIlacTalep ve DimBolge')
)
[void](Add-Table $birlesim $birlesimSatir 50 108 860 250 13 @(2.2, 3.6, 3.6))
[void](Add-BodyBox $birlesim 'Ortak yer: EIlacDB ve API Gateway. IlacAyirtma ile IlacTalep, Ilac ve Hasta tablolarına yabancı anahtarla bağlanır.' 50 368 860 48 16)
[void](Add-Caption $birlesim 'Tablo 1. e-İlaç ve İlaçRadar projelerinin karşılaştırması' 50 478 700)

$ekip = Add-TitleOnly $sunum 'Ekip ve görev dağılımı'
$ekipSatir = @(
  @('Ekip üyesi', 'Sorumluluk'),
  @('Arda Karakaya', 'MS SQL şema, veri ambarı, SSIS/SSAS, API Gateway ve teslim'),
  @('Burak Arıkan', 'İlaçRadar: eczane stoğu, ilaç ayırtma, talep haritası'),
  @('Osman Avcı', 'Doz hatırlatma, geç doz kaydırma, raporlu ilaç, vital, KPI'),
  @('Didem Deniz Demiralp', 'Vue.js arayüz, raporlar, grafikler ve Android uygulaması'),
  @('Nilay Sıla Kuku', 'Yaşlı yakını yetki matrisi, çocuk aşı takvimi, ilaç tanıma')
)
[void](Add-Table $ekip $ekipSatir 50 108 860 230 13 @(2.4, 6.6))
$linkKutu = Add-BodyBox $ekip "GitHub (herkese açık): https://github.com/ardakarakayaa/e-ilac`rTrello (herkese açık): https://trello.com/b/tsU56zwH" 50 356 860 70 16
Add-HyperlinkToText $linkKutu 'https://github.com/ardakarakayaa/e-ilac' 'https://github.com/ardakarakayaa/e-ilac'
Add-HyperlinkToText $linkKutu 'https://trello.com/b/tsU56zwH' 'https://trello.com/b/tsU56zwH'
[void](Add-Caption $ekip 'Tablo 2. Ekip üyeleri ve sorumluluklar' 50 478 500)

Add-Section $sunum 'Veri tabanı tasarımı' 'MS SQL Server 2022, EIlacDB' | Out-Null

$er = Add-TitleOnly $sunum 'Varlıklar ve ilişki modeli'
[void]$er.Shapes.AddPicture($erPng, $false, $true, 40, 108, 880, 293)
[void](Add-BodyBox $er 'EIlacDB içinde 37 dbo tablosu vardır. Tasarım 3NF hedeflidir: doz saatleri ReceteKalemSaat, etken maddeler EtkenMadde tablosunda durur. Tam diyagram SSMS içinde ER_Diyagrami olarak saklanır.' 50 408 860 64 15)
[void](Add-Caption $er 'Figür 2. Sadeleştirilmiş varlık ilişki modeli (oklar bir tarafından çok tarafına gider)' 50 478 820)

$kisit = Add-TitleOnly $sunum 'Veri bütünlüğü'
[void](Add-BodyBox $kisit @"
CHECK: alınmış dozun gerçekleşme zamanı boş olamaz (CK_DozPlani_Gerceklesen).

UNIQUE: bir ilaç aynı reçetede bir kez yer alır (UQ_ReceteKalem).

FOREIGN KEY: reçete silinince kalemleri de silinir (ON DELETE CASCADE).

Trigger: stok hareket defteri sonradan değiştirilemez (trg_IlacStokHareket_Degistirilemez).
"@ 40 112 430 340 15)
[void]$kisit.Shapes.AddPicture($kisitPng, $false, $true, 480, 112, 450, 257)
[void](Add-Caption $kisit 'Figür 3. EIlacDB içindeki 264 kısıtın türlere dağılımı (PK 47, FK 66, UNIQUE 23, CHECK 62, DEFAULT 66)' 40 478 880)

$indeks = Add-TitleOnly $sunum 'Sorgu performansı'
$indeksSatir = @(
  @('İndeks', 'Strateji', 'Hızlandırdığı sorgu'),
  @('IX_DozPlani_Bekleyen', 'Filtreli + kapsayan', 'Zamanı gelmiş bekleyen dozlar'),
  @('IX_DozPlani_Kalem_Zaman', 'Bileşik + kapsayan', 'Geç dozda sonraki dozların bulunması'),
  @('IX_Ilac_Ad', 'Kapsayan', 'İlaç adıyla arama'),
  @('UX_StokHaberVer_Aktif', 'Filtreli + benzersiz', 'Aynı ilaç için tek aktif stok bildirimi'),
  @('IX_VitalOlcum_Hasta_Tur', 'Bileşik + kapsayan', 'Hastanın vital geçmişi'),
  @('IX_FactDozUyum_Hasta', 'Kapsayan (ambar)', 'Hasta bazında uyum raporu')
)
[void](Add-Table $indeks $indeksSatir 40 108 880 268 12 @(3.1, 2.3, 3.6))
[void](Add-BodyBox $indeks 'Projede 37 kümelenmemiş indeks vardır. READ_COMMITTED_SNAPSHOT açıktır: okuyanlar yazanları beklemez.' 40 384 880 50 15)
[void](Add-Caption $indeks 'Tablo 3. Örnek indeksler ve kullanım amaçları' 40 478 600)

$nesne = Add-TitleOnly $sunum 'Programlanabilir nesneler'
$nesneSatir = @(
  @('Nesne', 'Adet'),
  @('View', '16'),
  @('Stored procedure', '37'),
  @('Kullanıcı tanımlı fonksiyon', '26'),
  @('Trigger', '3')
)
[void](Add-Table $nesne $nesneSatir 40 112 340 180 14 @(2.6, 1.2))
[void](Add-BodyBox $nesne @"
Örnek: sp_DozAlimKaydet
1. Onay yetkisini doğrular
2. Dozu ALINDI veya GEC_ALINDI yapar
3. Geç kalındıysa sonraki dozları kaydırır
4. Alınan miktarı stoktan düşer
5. Hastaya ve yakınına bildirim yazar

Beş adım tek transaction içindedir.
"@ 410 112 510 300 15)
[void](Add-BodyBox $nesne 'Örnek view: vw_BugunkuDozlar, vw_HastaUyumOzeti, dw.vw_KpiPanosu. Örnek fonksiyon: fn_OnayYetkisiVarMi, fn_TedaviUyumOrani.' 40 310 340 120 14)
[void](Add-Caption $nesne 'Tablo 4. Programlanabilir nesne sayıları' 40 478 500)

$yetki = Add-TitleOnly $sunum 'Yetkilendirme ve maskeleme'
$yetkiSatir = @(
  @('Rol', 'İzin', 'Engel'),
  @('rol_uygulama', 'Okuma, ekleme, güncelleme, yordam', 'Silme; stok ve denetim kaydını değiştirme'),
  @('rol_doktor', 'Takip görünümleri, maskeli hasta tablosu', 'Kullanıcı tablosu ve tüm yazma işlemleri'),
  @('rol_raporlama', 'Veri ambarı ve kimliksiz görünümler', 'Kullanıcı ve hasta tabloları'),
  @('rol_etl', 'ETL yordamını çalıştırma', 'Tablolara doğrudan erişim yok')
)
[void](Add-Table $yetki $yetkiSatir 36 108 888 210 12 @(1.8, 3.4, 3.8))
[void](Add-BodyBox $yetki 'Dinamik veri maskeleme 6 kolonda uygulanır: TcKimlikNo, Telefon, Eposta, SifreHash, KronikNot, DiplomaNo. Örnek: 123******01. Kanıt: database/07_guvenlik.sql.' 40 334 880 70 15)
[void](Add-Caption $yetki 'Tablo 5. Rol bazlı yetkiler' 40 478 400)

Add-Section $sunum 'Veri ambarı ve ETL' 'dw şeması, stg şeması ve SSIS paketleri' | Out-Null

$sema = Add-TitleOnly $sunum 'Yıldız şema'
[void]$sema.Shapes.AddPicture($yildiz, $false, $true, 36, 112, 888, 350)
[void](Add-Caption $sema 'Figür 4. dw yıldız şeması: 5 boyut ve 4 olgu. DimIlac 18.296 satırdır.' 40 478 820)

$matris = Add-TitleOnly $sunum 'Olgu ve boyut eşlemesi'
$matrisSatir = @(
  @('Olgu tablosu', 'DimTarih', 'DimHasta', 'DimIlac', 'DimBolge', 'DimVital'),
  @('FactDozUyum', '●', '●', '●', '', ''),
  @('FactIlacTalep', '●', '', '●', '●', ''),
  @('FactVitalOlcum', '●', '●', '', '', '●'),
  @('FactAsiTakip', '●', '●', '', '', '')
)
[void](Add-Table $matris $matrisSatir 40 112 880 200 13 @(2.4, 1.3, 1.3, 1.3, 1.3, 1.3))
[void](Add-BodyBox $matris @"
Konuya yönelik: doz uyumu, talep, vital ve aşı ayrı olgulardır.
Bütünleşik ve zamana bağlı: tüm olgular ortak DimTarih boyutunu kullanır.
Kimliksiz: DimHasta ad veya T.C. no tutmaz; yaş grubu ve cinsiyet tutar.
Canlı satırlar: DimTarih 366, DimHasta 13, DimIlac 18.296, DimBolge 39, DimVital 6.
"@ 40 328 880 120 15)
[void](Add-Caption $matris 'Tablo 6. Olgu tabloları ve bağlı oldukları boyutlar' 40 478 620)

$ssis = Add-TitleOnly $sunum 'ETL akışı ve SSIS paketleri'
[void](Add-BodyBox $ssis 'Extract: dbo tabloları   →   Staging: stg   →   Transform + Load: MERGE   →   Ambar: dw. T-SQL yolu dw.sp_EtlCalistir; SSIS sonrası dw.sp_SsisSonrasiYukle. Her çalışma dw.EtlCalismaLog tablosuna yazılır.' 40 104 880 52 14)
$ssisSatir = @(
  @('Paket', 'Yapı', 'Görev'),
  @('01_ExecuteSQL_DimTarih', 'Execute SQL Task', 'DimTarih doldurulur'),
  @('02_DataFlow_DimIlac', 'OLE DB Data Flow', 'dbo.Ilac → stg / DimIlac'),
  @('03_Sequence_FactTalep', 'Sequence Container', 'FactIlacTalep yüklenir'),
  @('04_ForeachLoop_CsvDoz', 'Foreach Loop + CSV', 'doz-kaynak.csv → stg.DozKaynak'),
  @('05_Master_Sequence', 'Execute Package', 'PaketKlasor ile alt paketler')
)
[void](Add-Table $ssis $ssisSatir 40 164 880 250 12 @(3.2, 2.4, 3.4))
[void](Add-Caption $ssis 'Tablo 7. Beş farklı türde SSIS paketi' 40 478 500)

Add-Section $sunum 'OLAP küpü ve ön yüz' 'SSAS Multidimensional, EIlacOLAP / EIlac, MOLAP' | Out-Null

$olcu = Add-TitleOnly $sunum 'Küpün boyutları ve ölçüleri'
$olcuSatir = @(
  @('Ölçü grubu', 'Ölçüler'),
  @('DozUyum', 'PlanlananDoz, ZamanindaAlinan, GecAlinan, Kacirilan, ToplamGecikmeDk'),
  @('IlacTalep', 'TalepSayisi, KarsilanmayanSayisi'),
  @('VitalOlcum', 'OlcumSayisi, KritikSayisi')
)
[void](Add-Table $olcu $olcuSatir 40 112 880 150 13 @(2.0, 7.0))
[void](Add-BodyBox $olcu @"
Boyutlar: DimTarih (yıl, çeyrek, ay, gün), DimHasta (yaş grubu, cinsiyet), DimIlac (ilaç, etken madde), DimBolge (il, ilçe), DimVital (ölçüm türü, birim).

Hesaplanan ölçüler: UyumOrani, GecikmeOrtalamasi, KritikOlcumOrani, KarsilanmamaOrani.

FactAsiTakip ambarda durur; küpte 3 ölçü grubu ve 9 toplam ölçü vardır. Visual Studio: ssas/EIlacOLAP.sln.
"@ 40 278 880 160 15)
[void](Add-Caption $olcu 'Tablo 8. EIlac küpündeki 3 ölçü grubu ve 9 ölçü' 40 478 560)

$mdx = Add-TitleOnly $sunum 'MDX ile küp analizi'
[void](Add-BodyBox $mdx @"
SELECT { [Measures].[TalepSayisi], [Measures].[KarsilanmayanSayisi] } ON COLUMNS,
NON EMPTY [DimBolge].[Il].[Il].MEMBERS ON ROWS
FROM [EIlac]
"@ 40 108 880 78 14)
$mdxSatir = @(
  @('İl', 'Talep', 'Karşılanmayan'),
  @('İstanbul', '39', '34'),
  @('İzmir', '39', '34'),
  @('Ankara', '8', '3'),
  @('Manisa', '5', '5')
)
[void](Add-Table $mdx $mdxSatir 40 196 520 170 13 @(2.2, 1.4, 1.8))
[void](Add-BodyBox $mdx @"
Canlı küp yanıtı:
• 2026 planlanan doz: 151
• Zamanında alınan: 38
• Uyum oranı: %25,2
• Manisa taleplerinin tümü karşılanmamış
• Kritik ölçüm en çok kan şekerinde (2)
"@ 580 196 340 210 14)
[void](Add-Caption $mdx 'Figür 5. İllere göre karşılanmayan ilaç talebi sorgusu ve canlı sonuç' 40 478 760)

$grafikSlayt = $sunum.Slides.AddSlide($sunum.Slides.Count + 1, (Get-Layout $sunum 'Başlıklı Resim'))
Set-ShapeText $grafikSlayt.Shapes.Title 'Küp sonuçları'
$grafikMetin = Get-ShapeByPlaceholder $grafikSlayt 2
Set-ShapeText $grafikMetin "Planlanan doz: 151`rZamanında: 38`rGeç alınan: 10`rKaçırılan: 103`rUyum: %25,2`rGecikme ort.: 17,3 dk`rKritik ölçüm: %8,3`rKarşılanmama: %83,5"
if ($grafikMetin) { $grafikMetin.TextFrame.TextRange.Font.Size = 16 }
$gPic = Get-ShapeByPlaceholder $grafikSlayt 18
$gLeft = 408; $gTop = 78; $gW = 486; $gH = 384
if ($gPic) {
  $gLeft = $gPic.Left; $gTop = $gPic.Top; $gW = $gPic.Width; $gH = $gPic.Height
  $gPic.Delete()
}
[void]$grafikSlayt.Shapes.AddPicture($grafikPng, $false, $true, $gLeft, $gTop, $gW, $gH)
[void](Add-Caption $grafikSlayt 'Figür 6. SSAS küpünden 2026 doz dağılımı' 66 478 320)

$web = Add-TitleOnly $sunum 'Küpün web projesine bağlanması'
$akisSatir = @(
  @('Adım', 'Bileşen', 'Görev'),
  @('1', 'SSAS küpü', 'EIlac, MDX'),
  @('2', 'SQL Server', 'sp_OlapKupuOku / bağlı sunucu EILAC_SSAS'),
  @('3', 'Takip servisi', 'SQL yolu yoksa yerel Adomd'),
  @('4', 'API Gateway', 'JWT ve ADMIN / DOKTOR denetimi'),
  @('5', 'Raporlar', 'Vue.js SSAS küpü kartı')
)
[void](Add-Table $web $akisSatir 40 112 880 220 13 @(1.0, 2.4, 5.6))
[void](Add-BodyBox $web 'Uç: GET /api/raporlar/olap. Kartta yıl, vital ve bölge kırılımı gösterilir. Küp kapalıysa ekran hata verir; sahte ölçü üretilmez. Uygulama hesabı eilac_app olduğu için takip servisi küpü Adomd ile de okuyabilir.' 40 348 880 90 15)
[void](Add-Caption $web 'Tablo 9. Küp verisinin ekrana ulaşma yolu' 40 478 560)

$ister = Add-TitleOnly $sunum 'İsterlerin karşılanması'
$isterSatir = @(
  @('İster (RDBMS - MsSQL)', 'Projedeki karşılığı'),
  @('En az 6 varlık', '37 dbo tablosu'),
  @('Uygun veri modeli', '3NF hedefli şema, 5 tür kısıt, ER diyagramı'),
  @('Sorgu performansı', '37 indeks: filtreli, kapsayan, bileşik'),
  @('ETL ile veri ambarı', 'stg ve dw şemaları, dw.sp_EtlCalistir'),
  @('En az 5 farklı türde SSIS paketi', '5 paket; 04 Foreach Loop + CSV'),
  @('Ambarın temel özellikleri', 'Yıldız şema: 5 boyut, 4 olgu'),
  @('Multidimensional SSAS', 'EIlacOLAP, MOLAP depolama'),
  @('En az 5 ölçü / küpte en az 5 ölçü', '9 ölçü, 3 ölçü grubunda'),
  @('Küp analizi', 'MDX sorgusu ve canlı küp sonuçları'),
  @('Küpün ön yüze bağlanması', 'Raporlar ekranı, SSAS küpü kartı')
)
[void](Add-Table $ister $isterSatir 40 138 880 330 11 @(3.6, 5.4))
[void](Add-Caption $ister 'Tablo 10. Ders isterleri ve karşılıkları' 40 478 500)

$kaynak = Add-TitleContent $sunum 'Kaynakça' @(
  '[1]  Proje GitHub deposu: https://github.com/ardakarakayaa/e-ilac',
  '[2]  Proje Trello panosu: https://trello.com/b/tsU56zwH',
  '[3]  Yaşar Gözüdeli, Yazılımcılar için SQL Server 2014 ve Veritabanı Programlama, Seçkin, 2014.',
  '[4]  Alejandro Vaisman ve Esteban Zimányi, Data Warehouse Systems, Springer, 2014.',
  '[5]  Microsoft, SQL Server Integration Services ve Analysis Services belgeleri.',
  '[6]  TİTCK ilaç listeleri: https://www.titck.gov.tr'
) 16
$kaynakGovde = Get-ShapeByPlaceholder $kaynak 7
Add-HyperlinkToText $kaynakGovde 'https://github.com/ardakarakayaa/e-ilac' 'https://github.com/ardakarakayaa/e-ilac'
Add-HyperlinkToText $kaynakGovde 'https://trello.com/b/tsU56zwH' 'https://trello.com/b/tsU56zwH'
Add-HyperlinkToText $kaynakGovde 'https://www.titck.gov.tr' 'https://www.titck.gov.tr'

$adet = $sunum.Slides.Count
$sunum.Save()
$sunum.Close()
Write-Host "Sunum yazildi: $cikti  slayt=$adet"
