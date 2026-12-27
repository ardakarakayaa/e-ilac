# VTYS betikleri kök .env ve süreç ortamını okur. Başka makinede MSSQL_SERVER yeter.
$ErrorActionPreference = 'Stop'

function Get-EIlacKok {
  return (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
}

function Get-EIlacEnvMap {
  $kok = Get-EIlacKok
  $map = @{}
  $dosya = Join-Path $kok '.env'
  if (Test-Path $dosya) {
    foreach ($satir in Get-Content -LiteralPath $dosya) {
      if ($satir -match '^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$') {
        $map[$Matches[1]] = $Matches[2].Trim().Trim('"').Trim("'")
      }
    }
  }
  foreach ($ad in @('MSSQL_SERVER', 'MSSQL_DATABASE', 'MSSQL_USER', 'MSSQL_PASSWORD')) {
    $deger = [Environment]::GetEnvironmentVariable($ad)
    if ($deger) { $map[$ad] = $deger }
  }
  return $map
}

function Get-EIlacSqlSunucu {
  $map = Get-EIlacEnvMap
  if ($map.MSSQL_SERVER) { return [string]$map.MSSQL_SERVER }
  return 'localhost'
}

function Get-EIlacOleDbBaglanti {
  param([string]$Sunucu = (Get-EIlacSqlSunucu))
  return "Data Source=$Sunucu;Initial Catalog=EIlacDB;Provider=MSOLEDBSQL;Integrated Security=SSPI;TrustServerCertificate=True;"
}

function Find-EIlacDtExec {
  $komut = Get-Command DTExec.exe -ErrorAction SilentlyContinue
  if ($komut -and (Test-Path $komut.Source)) { return $komut.Source }
  foreach ($surum in 170, 160, 150, 140, 130) {
    $yol = "C:\Program Files\Microsoft SQL Server\$surum\DTS\Binn\DTExec.exe"
    if (Test-Path $yol) { return $yol }
  }
  throw 'DTExec.exe bulunamadı. SQL Server Integration Services kurulu olmalıdır.'
}

function Find-EIlacDll {
  param([string[]]$Adaylar, [string]$Ad)
  foreach ($yol in $Adaylar) {
    if ($yol -and (Test-Path $yol)) { return $yol }
  }
  throw "$Ad bulunamadı."
}

function Find-EIlacManagedDts {
  $kok = 'C:\Windows\Microsoft.NET\assembly\GAC_MSIL\Microsoft.SqlServer.ManagedDTS'
  $dll = Get-ChildItem $kok -Recurse -Filter 'Microsoft.SqlServer.ManagedDTS.dll' -ErrorAction SilentlyContinue |
    Sort-Object FullName -Descending | Select-Object -First 1
  if (-not $dll) { throw 'Microsoft.SqlServer.ManagedDTS.dll bulunamadı. SSIS istemci araçları gerekir.' }
  return $dll.FullName
}

function Find-EIlacDtsPipeline {
  $kok = 'C:\Windows\Microsoft.NET\assembly\GAC_MSIL\Microsoft.SqlServer.DTSPipelineWrap'
  $dll = Get-ChildItem $kok -Recurse -Filter 'Microsoft.SQLServer.DTSPipelineWrap.dll' -ErrorAction SilentlyContinue |
    Sort-Object FullName -Descending | Select-Object -First 1
  if (-not $dll) { throw 'Microsoft.SQLServer.DTSPipelineWrap.dll bulunamadı.' }
  return $dll.FullName
}

function Find-EIlacDtsRuntimeWrap {
  $kok = 'C:\Windows\Microsoft.NET\assembly\GAC_64\Microsoft.SqlServer.DTSRuntimeWrap'
  $dll = Get-ChildItem $kok -Recurse -Filter 'Microsoft.SqlServer.DTSRuntimeWrap.dll' -ErrorAction SilentlyContinue |
    Sort-Object FullName -Descending | Select-Object -First 1
  if (-not $dll) { throw 'Microsoft.SqlServer.DTSRuntimeWrap.dll bulunamadı.' }
  return $dll.FullName
}

function Find-EIlacAmo {
  $aday = @()
  foreach ($surum in 170, 160, 150, 140) {
    $aday += "C:\Program Files\Microsoft SQL Server\$surum\Setup Bootstrap\SQL2022\x64\Microsoft.AnalysisServices.DLL"
    $aday += "C:\Program Files\Microsoft SQL Server\$surum\SDK\Assemblies\Microsoft.AnalysisServices.DLL"
    $aday += "C:\Program Files (x86)\Microsoft SQL Server\$surum\SDK\Assemblies\Microsoft.AnalysisServices.DLL"
  }
  $gac = Get-ChildItem 'C:\Windows\Microsoft.NET\assembly\GAC_MSIL\Microsoft.AnalysisServices' -Recurse -Filter 'Microsoft.AnalysisServices.dll' -ErrorAction SilentlyContinue |
    Sort-Object FullName -Descending | Select-Object -First 1
  if ($gac) { $aday = @($gac.FullName) + $aday }
  return Find-EIlacDll -Adaylar $aday -Ad 'Microsoft.AnalysisServices.DLL'
}

function Find-EIlacAmoCore {
  $amo = Find-EIlacAmo
  $core = Join-Path (Split-Path $amo -Parent) 'Microsoft.AnalysisServices.Core.DLL'
  if (Test-Path $core) { return $core }
  $gac = Get-ChildItem 'C:\Windows\Microsoft.NET\assembly\GAC_MSIL\Microsoft.AnalysisServices.Core' -Recurse -Filter 'Microsoft.AnalysisServices.Core.dll' -ErrorAction SilentlyContinue |
    Sort-Object FullName -Descending | Select-Object -First 1
  if ($gac) { return $gac.FullName }
  return $null
}

function Find-EIlacAdomd {
  $aday = @()
  foreach ($surum in 170, 160, 150, 140) {
    $aday += "C:\Program Files\Microsoft.NET\ADOMD.NET\$surum\Microsoft.AnalysisServices.AdomdClient.dll"
    $aday += "C:\Program Files (x86)\Microsoft.NET\ADOMD.NET\$surum\Microsoft.AnalysisServices.AdomdClient.dll"
  }
  $gac = Get-ChildItem 'C:\Windows\Microsoft.NET\assembly\GAC_MSIL\Microsoft.AnalysisServices.AdomdClient' -Recurse -Filter 'Microsoft.AnalysisServices.AdomdClient.dll' -ErrorAction SilentlyContinue |
    Sort-Object FullName -Descending | Select-Object -First 1
  if ($gac) { $aday = @($gac.FullName) + $aday }
  return Find-EIlacDll -Adaylar $aday -Ad 'Microsoft.AnalysisServices.AdomdClient.dll'
}

function Find-EIlacCsc {
  foreach ($yol in @(
      'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe',
      'C:\Windows\Microsoft.NET\Framework\v4.0.30319\csc.exe'
    )) {
    if (Test-Path $yol) { return $yol }
  }
  throw 'csc.exe bulunamadı. .NET Framework 4.x gerekir.'
}
