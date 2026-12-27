# SSAS küpünden MDX okur; JSON üretir. Takip servisi OPENQUERY yoksa bunu kullanır.
param(
  [string]$Sunucu = 'localhost',
  [string]$Katalog = 'EIlacOLAP'
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Ortam.ps1')
# Node spawnSync UTF-8 okur; Windows PowerShell varsayılanı OEM/ANSI olduğu için Türkçe bozulur.
$utf8 = New-Object System.Text.UTF8Encoding $false
[Console]::OutputEncoding = $utf8
$OutputEncoding = $utf8
Add-Type -Path (Find-EIlacAdomd)
$cn = New-Object Microsoft.AnalysisServices.AdomdClient.AdomdConnection "Data Source=$Sunucu;Catalog=$Katalog;Integrated Security=SSPI;"
$cn.Open()

function Invoke-Mdx($mdx) {
  $cmd = $cn.CreateCommand()
  $cmd.CommandText = $mdx
  $r = $cmd.ExecuteReader()
  $satirlar = @()
  while ($r.Read()) {
    $o = [ordered]@{}
    for ($i = 0; $i -lt $r.FieldCount; $i++) { $o[$r.GetName($i)] = $r.GetValue($i) }
    $satirlar += [pscustomobject]$o
  }
  $r.Close()
  return $satirlar
}

$yillik = Invoke-Mdx @"
SELECT { [Measures].[PlanlananDoz], [Measures].[ZamanindaAlinan], [Measures].[UyumOrani], [Measures].[GecikmeOrtalamasi], [Measures].[TalepSayisi], [Measures].[KarsilanmayanSayisi], [Measures].[KarsilanmamaOrani], [Measures].[OlcumSayisi], [Measures].[KritikSayisi], [Measures].[KritikOlcumOrani] } ON COLUMNS,
NON EMPTY [DimTarih].[Yil].[Yil].MEMBERS ON ROWS
FROM [EIlac]
"@
$vital = Invoke-Mdx @"
SELECT { [Measures].[OlcumSayisi], [Measures].[KritikSayisi] } ON COLUMNS,
NON EMPTY [DimVital].[Ad].[Ad].MEMBERS ON ROWS
FROM [EIlac]
"@
$bolge = Invoke-Mdx @"
SELECT { [Measures].[TalepSayisi], [Measures].[KarsilanmayanSayisi] } ON COLUMNS,
NON EMPTY [DimBolge].[Il].[Il].MEMBERS ON ROWS
FROM [EIlac]
"@
$cn.Close()
@{ kaynak = 'ssas'; katalog = $Katalog; kup = 'EIlac'; yillik = $yillik; vital = $vital; bolge = $bolge } | ConvertTo-Json -Depth 6 -Compress
