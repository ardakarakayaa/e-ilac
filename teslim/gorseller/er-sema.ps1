$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$cikti = Join-Path $PSScriptRoot 'er-sema.png'
$bmp = New-Object System.Drawing.Bitmap 1500, 500
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.Clear([System.Drawing.Color]::White)
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit

$font = New-Object System.Drawing.Font 'Calibri', 16, ([System.Drawing.FontStyle]::Bold)
$kalem = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(15, 76, 117), 2)
$ok = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(15, 76, 117), 2)
$ok.CustomEndCap = New-Object System.Drawing.Drawing2D.AdjustableArrowCap 5, 6
$acik = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(232, 241, 248))
$koyuKutu = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(15, 76, 117))
$yaziKoyu = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(20, 55, 90))

function Kutu([int]$x, [int]$y, [int]$w, [int]$h, [string]$ad, [bool]$vurgu) {
  $rect = New-Object System.Drawing.Rectangle $x, $y, $w, $h
  if ($vurgu) { $g.FillRectangle($koyuKutu, $rect); $yazi = [System.Drawing.Brushes]::White }
  else { $g.FillRectangle($acik, $rect); $yazi = $yaziKoyu }
  $g.DrawRectangle($kalem, $rect)
  $sf = New-Object System.Drawing.StringFormat
  $sf.Alignment = [System.Drawing.StringAlignment]::Center
  $sf.LineAlignment = [System.Drawing.StringAlignment]::Center
  $g.DrawString($ad, $font, $yazi, (New-Object System.Drawing.RectangleF $x, $y, $w, $h), $sf)
}

function Ok([int]$x1, [int]$y1, [int]$x2, [int]$y2) {
  $g.DrawLine($ok, $x1, $y1, $x2, $y2)
}

Kutu 40 80 150 56 'Rol' $false
Kutu 250 80 170 56 'Kullanici' $false
Kutu 500 40 170 56 'HastaYakin' $false
Kutu 500 140 170 56 'Hasta' $true
Kutu 760 140 170 56 'VitalOlcum' $false
Kutu 1010 140 150 56 'VitalTur' $false
Kutu 250 250 170 56 'Doktor' $false
Kutu 500 250 170 56 'Recete' $true
Kutu 760 250 180 56 'ReceteKalem' $true
Kutu 1030 250 160 56 'DozPlani' $true
Kutu 500 380 170 56 'EtkenMadde' $false
Kutu 760 380 180 56 'Ilac' $true
Kutu 1030 380 200 56 'IlacStokHareket' $false

Ok 190 108 250 108
Ok 420 108 500 68
Ok 420 108 500 168
Ok 670 168 760 168
Ok 930 168 1010 168
Ok 335 136 335 250
Ok 420 278 500 278
Ok 670 278 760 278
Ok 940 278 1030 278
Ok 850 306 850 380
Ok 670 408 760 408
Ok 1110 306 1110 380

$bmp.Save($cikti, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
Write-Host "Yazildi: $cikti"
