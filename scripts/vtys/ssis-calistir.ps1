$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Ortam.ps1')
$kok = Get-EIlacKok
$ssis = Join-Path $kok 'ssis'
$veri = Join-Path $ssis 'veri'
New-Item -ItemType Directory -Force -Path $veri | Out-Null

# OLE DB dizesi noktalı virgül içerdiği için DTExec /SET ile yazılamaz.
# Paketler bu makinenin .env / MSSQL_SERVER değerine göre yeniden üretilir.
& (Join-Path $PSScriptRoot 'ssis-uret.ps1')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$dtexec = Find-EIlacDtExec
$paketler = @(
  '01_ExecuteSQL_DimTarih.dtsx',
  '02_DataFlow_DimIlac.dtsx',
  '03_Sequence_FactTalep.dtsx',
  '04_ForeachLoop_CsvDoz.dtsx',
  '05_Master_Sequence.dtsx'
)
Push-Location $ssis
try {
  foreach ($p in $paketler) {
    Write-Host "=== $p ==="
    $dtArgs = @('/F', (Join-Path $ssis $p), '/REPORTING', 'E')
    if ($p -eq '04_ForeachLoop_CsvDoz.dtsx') {
      $dtArgs += @('/SET', "\Package.Variables[User::CsvKlasor].Properties[Value];$veri")
      $dtArgs += @('/SET', "\Package.Variables[User::CsvYol].Properties[Value];$(Join-Path $veri 'doz-kaynak.csv')")
    }
    if ($p -eq '05_Master_Sequence.dtsx') {
      $dtArgs += @('/SET', "\Package.Variables[User::PaketKlasor].Properties[Value];$ssis")
    }
    & $dtexec @dtArgs
    if ($LASTEXITCODE -ne 0) { throw "$p başarısız (kod $LASTEXITCODE)" }
  }
} finally {
  Pop-Location
}
Write-Host 'Beş SSIS paketi tamamlandı.'
