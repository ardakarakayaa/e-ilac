# EIlacOLAP

Çok boyutlu SSAS küpü. Kurulum: `npm run ssas:kur`. Betik SQL sunucusunu kök `.env` içindeki `MSSQL_SERVER` değerinden okur; başka makinede önce `.env` dosyasını oluşturun.

- Çözüm: `EIlacOLAP.sln`
- Proje: `EIlacOLAP/EIlacOLAP.dwproj`
- Visual Studio: Analysis Services → Import from Server (Database) → `localhost` / `EIlacOLAP`

Hesaplanan ölçüler: `UyumOrani`, `GecikmeOrtalamasi`, `KritikOlcumOrani`, `KarsilanmamaOrani`.
