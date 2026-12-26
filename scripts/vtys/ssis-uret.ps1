$ErrorActionPreference = 'Stop'
$kok = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
if (-not (Test-Path (Join-Path $kok 'package.json'))) { $kok = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path }
$csc = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$dts = 'C:\Windows\Microsoft.NET\assembly\GAC_MSIL\Microsoft.SqlServer.ManagedDTS\v4.0_16.0.0.0__89845dcd8080cc91\Microsoft.SqlServer.ManagedDTS.dll'
$pipe = 'C:\Windows\Microsoft.NET\assembly\GAC_MSIL\Microsoft.SqlServer.DTSPipelineWrap\v4.0_16.0.0.0__89845dcd8080cc91\Microsoft.SQLServer.DTSPipelineWrap.dll'
$wrap = 'C:\Windows\Microsoft.NET\assembly\GAC_64\Microsoft.SqlServer.DTSRuntimeWrap\v4.0_16.0.0.0__89845dcd8080cc91\Microsoft.SqlServer.DTSRuntimeWrap.dll'
$exe = Join-Path $PSScriptRoot 'SsisPaketUret.exe'
& $csc /nologo /r:$dts /r:$pipe /r:$wrap /out:$exe (Join-Path $PSScriptRoot 'SsisPaketUret.cs')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& $exe $kok 'localhost\MSSQLSERVER01'
exit $LASTEXITCODE
