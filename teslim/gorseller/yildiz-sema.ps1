$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$cikti = Join-Path $PSScriptRoot 'yildiz-sema.png'
$bmp = New-Object System.Drawing.Bitmap 1600, 780
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.Clear([System.Drawing.Color]::White)
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit

$fontBaslik = New-Object System.Drawing.Font 'Calibri', 28, ([System.Drawing.FontStyle]::Bold)
$fontKutu = New-Object System.Drawing.Font 'Calibri', 20, ([System.Drawing.FontStyle]::Bold)
$fontAlt = New-Object System.Drawing.Font 'Calibri', 15
$fircaKoyu = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(20, 55, 90))
$fircaFact = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(15, 76, 117))
$fircaDim = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(232, 241, 248))
$kalem = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(15, 76, 117), 3)

function Kutu([int]$x, [int]$y, [int]$w, [int]$h, [string]$baslik, [string]$alt, [bool]$fact) {
  $rect = New-Object System.Drawing.Rectangle $x, $y, $w, $h
  if ($fact) {
    $g.FillRectangle($fircaFact, $rect)
    $yazi = [System.Drawing.Brushes]::White
  } else {
    $g.FillRectangle($fircaDim, $rect)
    $yazi = $fircaKoyu
  }
  $g.DrawRectangle($kalem, $rect)
  $sf = New-Object System.Drawing.StringFormat
  $sf.Alignment = [System.Drawing.StringAlignment]::Center
  $sf.LineAlignment = [System.Drawing.StringAlignment]::Center
  $ust = New-Object System.Drawing.RectangleF $x, ($y + 12), $w, 42
  $g.DrawString($baslik, $fontKutu, $yazi, $ust, $sf)
  $altR = New-Object System.Drawing.RectangleF ($x + 10), ($y + 56), ($w - 20), ($h - 68)
  $g.DrawString($alt, $fontAlt, $yazi, $altR, $sf)
}

$g.DrawString('Boyutlar', $fontBaslik, $fircaKoyu, 36, 18)
Kutu 36 70 290 168 'DimTarih' "Yıl, çeyrek, ay, gün`n118 satır" $false
Kutu 346 70 290 168 'DimHasta' "Yaş grubu, cinsiyet`nkimliksiz · 13 satır" $false
Kutu 656 70 290 168 'DimIlac' "Ad, etken madde, form`n18.296 satır" $false
Kutu 966 70 290 168 'DimBolge' "İl, ilçe`n39 satır" $false
Kutu 1276 70 288 168 'DimVital' "Tür, birim, eşik`n6 satır" $false

$g.DrawString('Olgu tabloları', $fontBaslik, $fircaKoyu, 36, 270)
Kutu 36 330 370 250 'FactDozUyum' "Planlanan doz`nZamanında / geç / kaçırılan`nGecikme dakikası" $true
Kutu 426 330 370 250 'FactIlacTalep' "Talep sayısı`nKarşılanmayan sayı`nBölge ve ilaç kırılımı" $true
Kutu 816 330 370 250 'FactVitalOlcum' "Ölçüm sayısı`nKritik ölçüm sayısı`nVital tür kırılımı" $true
Kutu 1206 330 358 250 'FactAsiTakip' "Aşı takip olgusu`nHasta ve tarih kırılımı" $true

$g.DrawString('Kaynak: EIlacDB   dw şeması   SSIS staging: stg     Küp: EIlacOLAP / EIlac', $fontAlt, $fircaKoyu, 36, 620)

$bmp.Save($cikti, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
Write-Host "Yazildi: $cikti"
