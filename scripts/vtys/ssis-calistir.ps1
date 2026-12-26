$ErrorActionPreference = 'Stop'
$kok = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$dtexec = 'C:\Program Files\Microsoft SQL Server\160\DTS\Binn\DTExec.exe'
$paketler = @(
  '01_ExecuteSQL_DimTarih.dtsx',
  '02_DataFlow_DimIlac.dtsx',
  '03_Sequence_FactTalep.dtsx',
  '04_DataFlow_FactDoz.dtsx',
  '05_Master_Sequence.dtsx'
)
foreach ($p in $paketler) {
  Write-Host "=== $p ==="
  & $dtexec /F (Join-Path $kok "ssis\$p") /REPORTING E
  if ($LASTEXITCODE -ne 0) { throw "$p başarısız (kod $LASTEXITCODE)" }
}
Write-Host 'Beş SSIS paketi tamamlandı.'
