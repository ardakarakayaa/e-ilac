$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$cikti = Join-Path $PSScriptRoot 'kisit-grafik.png'
$bmp = New-Object System.Drawing.Bitmap 980, 560
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.Clear([System.Drawing.Color]::White)
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit

$fontBaslik = New-Object System.Drawing.Font 'Calibri', 20, ([System.Drawing.FontStyle]::Bold)
$fontEksen = New-Object System.Drawing.Font 'Calibri', 13
$fontDeger = New-Object System.Drawing.Font 'Calibri', 16, ([System.Drawing.FontStyle]::Bold)
$firca = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(70, 110, 150))
$koyu = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(30, 30, 30))
$kalem = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(80, 80, 80), 2)

$etiket = @('DEFAULT', 'FOREIGN KEY', 'CHECK', 'PRIMARY KEY', 'UNIQUE')
$degerler = @(66, 66, 62, 47, 23)
$max = 80
$taban = 470
$sol = 90
$genislik = 110
$bosluk = 55
$yukseklikMax = 380

$g.DrawLine($kalem, 60, 40, 60, $taban)
$g.DrawLine($kalem, 60, $taban, 940, $taban)
for ($i = 0; $i -le 4; $i++) {
  $v = [int]($max * $i / 4)
  $y = $taban - [int]($yukseklikMax * $i / 4)
  $g.DrawString("$v", $fontEksen, $koyu, 22, $y - 10)
}

for ($i = 0; $i -lt $degerler.Count; $i++) {
  $h = [int]($yukseklikMax * $degerler[$i] / $max)
  $x = $sol + $i * ($genislik + $bosluk)
  $y = $taban - $h
  $g.FillRectangle($firca, $x, $y, $genislik, $h)
  $g.DrawString([string]$degerler[$i], $fontDeger, $koyu, $x + 32, $y - 26)
  $sf = New-Object System.Drawing.StringFormat
  $sf.Alignment = [System.Drawing.StringAlignment]::Center
  $rect = New-Object System.Drawing.RectangleF ($x - 18), ($taban + 12), ($genislik + 36), 48
  $g.DrawString($etiket[$i], $fontEksen, $koyu, $rect, $sf)
}

$bmp.Save($cikti, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
Write-Host "Yazildi: $cikti"
