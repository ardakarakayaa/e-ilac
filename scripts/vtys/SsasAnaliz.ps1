# Küp analizi: ölçü ve boyut sayıları + örnek MDX.
$ErrorActionPreference = 'Stop'
Add-Type -Path 'C:\Program Files\Microsoft.NET\ADOMD.NET\160\Microsoft.AnalysisServices.AdomdClient.dll'
$cn = New-Object Microsoft.AnalysisServices.AdomdClient.AdomdConnection 'Data Source=localhost;Catalog=EIlacOLAP;Integrated Security=SSPI;'
$cn.Open()
$boyut = $cn.Cubes['EIlac'].Dimensions.Count
Write-Host "Küp boyut sayısı (Measures dahil)=$boyut"
$cmd = $cn.CreateCommand()
$cmd.CommandText = 'SELECT { [Measures].[PlanlananDoz], [Measures].[OlcumSayisi], [Measures].[TalepSayisi] } ON 0, [DimTarih].[Yil].[Yil].MEMBERS ON 1 FROM [EIlac]'
$r = $cmd.ExecuteReader()
while ($r.Read()) {
  $vals = @(); for ($i=0; $i -lt $r.FieldCount; $i++) { $vals += [string]$r.GetValue($i) }
  Write-Host ($vals -join ' | ')
}
$r.Close(); $cn.Close()
