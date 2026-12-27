$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Ortam.ps1')
$csc = Find-EIlacCsc
$amo = Find-EIlacAmo
$core = Find-EIlacAmoCore
$exe = Join-Path $PSScriptRoot 'SsasKupKur.exe'
$kok = Get-EIlacKok
$sunucu = Get-EIlacSqlSunucu
$refs = @("/r:$amo")
if ($core) { $refs += "/r:$core" }
& $csc /nologo @refs /out:$exe (Join-Path $PSScriptRoot 'SsasKupKur.cs')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& $exe 'localhost' $sunucu $kok
if ($LASTEXITCODE -eq 2) {
  Write-Host 'SSAS Tabular kipte. Çok boyutlu kip için yönetici olarak scripts/vtys/SsasModMultidimensional.ps1 çalıştırın.'
  exit 2
}
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
sqlcmd -S $sunucu -E -C -b -i (Join-Path $PSScriptRoot 'BagliSunucuKur.sql')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
sqlcmd -S $sunucu -E -C -b -I -f 65001 -i (Join-Path $kok 'database\25_olap_ssas_baglanti.sql')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
powershell -NoProfile -File (Join-Path $PSScriptRoot 'SsasAnaliz.ps1')
exit $LASTEXITCODE
