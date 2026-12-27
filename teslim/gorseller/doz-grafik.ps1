$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$cikti = Join-Path $PSScriptRoot 'doz-grafik.png'
$bmp = New-Object System.Drawing.Bitmap 1100, 720
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.Clear([System.Drawing.Color]::White)
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit

$fontBaslik = New-Object System.Drawing.Font 'Calibri', 22, ([System.Drawing.FontStyle]::Bold)
$fontEksen = New-Object System.Drawing.Font 'Calibri', 14
$fontDeger = New-Object System.Drawing.Font 'Calibri', 16, ([System.Drawing.FontStyle]::Bold)
$firca = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(15, 76, 117))
$firca2 = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(196, 122, 44))
$firca3 = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(153, 42, 54))
$kalem = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(80, 80, 80), 2)
$koyu = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(30, 30, 30))

$g.DrawString('2026 doz sonuçları', $fontBaslik, $koyu, 40, 20)

$degerler = @(38, 10, 103)
$etiket = @('Zamanında', 'Geç alındı', 'Kaçırıldı')
$renkler = @($firca, $firca2, $firca3)
$max = 120
$taban = 620
$sol = 120
$genislik = 160
$bosluk = 140
$yukseklikMax = 460

$g.DrawLine($kalem, 80, 80, 80, $taban)
$g.DrawLine($kalem, 80, $taban, 1040, $taban)
for ($i = 0; $i -le 6; $i++) {
  $v = [int]($max * $i / 6)
  $y = $taban - [int]($yukseklikMax * $i / 6)
  $g.DrawString("$v", $fontEksen, $koyu, 40, $y - 10)
  $g.DrawLine($kalem, 76, $y, 84, $y)
}

for ($i = 0; $i -lt 3; $i++) {
  $h = [int]($yukseklikMax * $degerler[$i] / $max)
  $x = $sol + $i * ($genislik + $bosluk)
  $y = $taban - $h
  $g.FillRectangle($renkler[$i], $x, $y, $genislik, $h)
  $g.DrawString([string]$degerler[$i], $fontDeger, $koyu, $x + 55, $y - 28)
  $g.DrawString($etiket[$i], $fontEksen, $koyu, $x + 20, $taban + 16)
}

$bmp.Save($cikti, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
Write-Host "Yazildi: $cikti"
