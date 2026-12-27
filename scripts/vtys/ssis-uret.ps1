$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Ortam.ps1')
$kok = Get-EIlacKok
$csc = Find-EIlacCsc
$dts = Find-EIlacManagedDts
$pipe = Find-EIlacDtsPipeline
$wrap = Find-EIlacDtsRuntimeWrap
$exe = Join-Path $PSScriptRoot 'SsisPaketUret.exe'
$sunucu = Get-EIlacSqlSunucu
& $csc /nologo /r:$dts /r:$pipe /r:$wrap /out:$exe (Join-Path $PSScriptRoot 'SsisPaketUret.cs')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& $exe $kok $sunucu
exit $LASTEXITCODE
