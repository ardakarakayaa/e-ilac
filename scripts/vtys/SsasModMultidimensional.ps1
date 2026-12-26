# SSAS örneğini çok boyutlu kipe alır. Yönetici olarak çalıştırılmalıdır.
# Tabular veritabanı varsa silinmeden kip değişmez; bu kurulumda katalog boş olmalıdır.
$ErrorActionPreference = 'Stop'
$adaylar = @(
  "${env:ProgramFiles}\Microsoft SQL Server\MSAS16.MSSQLSERVER\OLAP\Config\msmdsrv.ini",
  "${env:ProgramFiles}\Microsoft SQL Server\MSAS16.MSSQLSERVER01\OLAP\Config\msmdsrv.ini"
)
$ini = $adaylar | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $ini) { throw "msmdsrv.ini bulunamadı." }

Write-Host "INI: $ini"
$metin = Get-Content -LiteralPath $ini -Raw
if ($metin -notmatch '<DeploymentMode>\s*\d+\s*</DeploymentMode>') {
  throw "DeploymentMode düğümü bulunamadı."
}
$yeni = [regex]::Replace($metin, '<DeploymentMode>\s*\d+\s*</DeploymentMode>', '<DeploymentMode>0</DeploymentMode>')
Stop-Service -Name 'MSSQLServerOLAPService' -Force
Set-Content -LiteralPath $ini -Value $yeni -Encoding UTF8
Start-Service -Name 'MSSQLServerOLAPService'
Start-Sleep -Seconds 3
Write-Host "SSAS çok boyutlu kipe alındı (DeploymentMode=0)."
