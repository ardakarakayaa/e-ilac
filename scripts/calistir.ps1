# Tek tik baslatici: saglikli yigin varsa tarayiciyi acar, yarim kalmis
# e-ilac sureclerini temizler, sonra yigini ayaga kaldirir.
$ErrorActionPreference = 'Continue'
$kok = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $kok
$gatewayPort = 8090
$env:GATEWAY_PORT = "$gatewayPort"
$servisPortlari = @(5173, $gatewayPort, 4002, 4003, 4004, 4005, 4006, 4007, 50051)

function Test-Url([string]$url) {
  try {
    $yanit = Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 2
    return $yanit.StatusCode -ge 200 -and $yanit.StatusCode -lt 500
  } catch {
    return $false
  }
}

function Get-Health {
  try {
    return Invoke-RestMethod "http://127.0.0.1:$gatewayPort/api/health" -TimeoutSec 2
  } catch {
    return $null
  }
}

function Test-YiginHazir {
  $saglik = Get-Health
  return ($saglik -and $saglik.durum -eq 'UP' -and (Test-Url 'http://localhost:5173'))
}

function Get-Dinleyen([int]$port) {
  $idler = @()
  foreach ($satir in (netstat -ano -p tcp)) {
    if ($satir -match ":$port\s+\S+\s+LISTENING\s+(\d+)\s*$") {
      $idler += [int]$Matches[1]
    }
  }
  return @($idler | Select-Object -Unique)
}

function Get-KorunanPidler {
  $korunan = @{}
  $hepsi = @(Get-CimInstance Win32_Process)
  $simdiki = $PID
  while ($simdiki) {
    $korunan[[int]$simdiki] = $true
    $surec = $hepsi | Where-Object { $_.ProcessId -eq $simdiki } | Select-Object -First 1
    if (-not $surec) { break }
    $simdiki = [int]$surec.ParentProcessId
    if ($korunan.ContainsKey($simdiki)) { break }
  }
  return $korunan
}

function Test-RepoSureci($surec) {
  $cmd = [string]$surec.CommandLine
  if (-not $cmd) { return $false }
  if ($cmd -match 'cursor-agent|calistir\.ps1|calistir\.bat') { return $false }
  if ($cmd -like '*com.eilac.gateway.GatewayApplication*') { return $true }
  if ($cmd -like "*$kok\scripts\yigin.mjs*") { return $true }
  if ($cmd -like "*$kok\frontend\node_modules*vite*") { return $true }
  if ($cmd -like "*$kok\gateway*") { return $true }
  if ($cmd -like "*$kok\services\*") { return $true }
  return $false
}

function Test-YiginEbeveyn($surec) {
  $cmd = [string]$surec.CommandLine
  if ($surec.Name -eq 'cmd.exe' -and $cmd -match 'vite|spring-boot|mvnw|yigin') { return $true }
  if ($surec.Name -eq 'node.exe' -and $cmd -match 'npm-cli\.js.*(run dev|run yigin)|yigin\.mjs') { return $true }
  if ($surec.Name -eq 'java.exe' -and $cmd -match 'spring-boot:run|GatewayApplication|e-ilac\\gateway') { return $true }
  return $false
}

function Get-RepoSurecleri {
  $hepsi = @(Get-CimInstance Win32_Process)
  $korunan = Get-KorunanPidler
  $secilen = @{}
  foreach ($surec in $hepsi) {
    if ($korunan.ContainsKey([int]$surec.ProcessId)) { continue }
    if (Test-RepoSureci $surec) { $secilen[$surec.ProcessId] = $surec }
  }
  $degisti = $true
  while ($degisti) {
    $degisti = $false
    foreach ($surec in @($secilen.Values)) {
      $ebeveyn = $hepsi | Where-Object { $_.ProcessId -eq $surec.ParentProcessId } | Select-Object -First 1
      if (-not $ebeveyn) { continue }
      if ($korunan.ContainsKey([int]$ebeveyn.ProcessId)) { continue }
      if ($secilen.ContainsKey($ebeveyn.ProcessId)) { continue }
      if (Test-YiginEbeveyn $ebeveyn) {
        $secilen[$ebeveyn.ProcessId] = $ebeveyn
        $degisti = $true
      }
    }
  }
  return @($secilen.Values)
}

if (Test-YiginHazir) {
  Start-Process 'http://localhost:5173'
  Write-Host 'Uygulama zaten acik: http://localhost:5173'
  exit 0
}

node (Join-Path $kok 'scripts\yigin-kontrol.mjs')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$repoPid = @{}
foreach ($surec in Get-RepoSurecleri) { $repoPid[[int]$surec.ProcessId] = $true }

$yabanci = @()
foreach ($port in $servisPortlari) {
  foreach ($surecId in Get-Dinleyen $port) {
    if (-not $repoPid.ContainsKey([int]$surecId)) {
      $ad = (Get-Process -Id $surecId -ErrorAction SilentlyContinue).ProcessName
      $yabanci += "$port ($ad/$surecId)"
    }
  }
}
if ($yabanci.Count) {
  Write-Host "Port baska bir programda: $($yabanci -join ', ')"
  exit 1
}

if ($repoPid.Count) {
  Write-Host 'Yarim kalmis e-ilac surecleri kapatiliyor...'
  $kokPidler = @()
  $repoSurecleri = Get-RepoSurecleri
  foreach ($surec in $repoSurecleri) {
    if (-not $repoPid.ContainsKey([int]$surec.ParentProcessId)) {
      $kokPidler += [int]$surec.ProcessId
    }
  }
  foreach ($surecId in ($kokPidler | Select-Object -Unique)) {
    if ($surecId -eq $PID) { continue }
    & taskkill.exe /PID $surecId /T /F | Out-Null
  }
  $bitis = (Get-Date).AddSeconds(15)
  do {
    $dolu = @($servisPortlari | Where-Object { (Get-Dinleyen $_).Count })
    if (-not $dolu.Count) { break }
    Start-Sleep -Milliseconds 400
  } while ((Get-Date) -lt $bitis)
}

Start-Process powershell -WindowStyle Hidden -ArgumentList @(
  '-NoProfile',
  '-Command',
  "for (`$i = 0; `$i -lt 90; `$i++) { try { `$h = Invoke-RestMethod 'http://127.0.0.1:$gatewayPort/api/health' -TimeoutSec 2; `$v = Invoke-WebRequest 'http://localhost:5173' -UseBasicParsing -TimeoutSec 2; if (`$h.durum -eq 'UP' -and `$v.StatusCode -eq 200) { Start-Process 'http://localhost:5173'; exit 0 } } catch {} Start-Sleep -Seconds 2 }; exit 1"
)

Write-Host 'e-Ilac baslatiliyor. MSSQL acik olmali.'
Write-Host 'Telefon APK ayni Wi-Fi uzerinden gateway 8090 portuna baglanir.'
Write-Host 'Durdurmak icin bu pencerede Ctrl+C.'
Write-Host ''
npm run yigin
Write-Host ''
Write-Host 'Yigin durdu.'
exit $LASTEXITCODE
