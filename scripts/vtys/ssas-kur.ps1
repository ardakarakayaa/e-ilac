$ErrorActionPreference = 'Stop'
$csc = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$amo = 'C:\Program Files\Microsoft SQL Server\160\Setup Bootstrap\SQL2022\x64\Microsoft.AnalysisServices.DLL'
$core = 'C:\Program Files\Microsoft SQL Server\160\Setup Bootstrap\SQL2022\x64\Microsoft.AnalysisServices.Core.DLL'
$exe = Join-Path $PSScriptRoot 'SsasKupKur.exe'
$refs = @("/r:$amo")
if (Test-Path $core) { $refs += "/r:$core" }
& $csc /nologo @refs /out:$exe (Join-Path $PSScriptRoot 'SsasKupKur.cs')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& $exe 'localhost' 'localhost\MSSQLSERVER01'
if ($LASTEXITCODE -eq 2) {
  Write-Host 'SSAS Tabular kipte. Çok boyutlu kip için yönetici olarak scripts/vtys/SsasModMultidimensional.ps1 çalıştırın.'
  exit 2
}
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
sqlcmd -S 'localhost\MSSQLSERVER01' -E -C -b -i (Join-Path $PSScriptRoot 'BagliSunucuKur.sql')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
sqlcmd -S 'localhost\MSSQLSERVER01' -E -C -b -I -f 65001 -i (Join-Path $PSScriptRoot '..\..\database\25_olap_ssas_baglanti.sql')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
powershell -NoProfile -File (Join-Path $PSScriptRoot 'SsasAnaliz.ps1')
exit $LASTEXITCODE
