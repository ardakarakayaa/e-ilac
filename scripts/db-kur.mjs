// e-İlaç veritabanını MS SQL Server üzerinde sıfırdan kurar (sqlcmd gerekir).
//   npm run db:kur              -> 00..08 + 10 (TİTCK ilaç kataloğu şeması) + 11 (doz hatırlatıcı / raporlu takip)
//                                  + 13 (randevu listesi ve hasta listesi) + 14 (demo barkod düzeltmesi)
//                                  + 15 (randevu tablosu, kayıt ve iptal)
//                                  + 16 (yakın matrisi / 2026 aşı takvimi / ilaç tanıma)
//                                  + 18 (İlaçRadar eczacı-eczane bağlantısı ve Manisa eczaneleri)
//                                  + 19 (vital ölçüm ve KPI raporlama)
//                                  + 21 (üye kaydı / şifre sıfırlama)
//                                  + 22 (yakın hesabına kendi hasta kaydı)
//                                  + 23 (örnek vital yenileme) + 24 (5. ambar boyutu) + 25 (OLAP/SSAS bağlantısı)
//                                  + 26 (doktor hasta kaydı ve ayırtma yetkisi)
//                                  + 27 (üretilmiş prospektüs özetinin dbo.Prospektus listesine yazılması)
//                                  + 28 (TİTCK KÜB/KT indeksi)
//                                  + 29 (ilaç kaydını listeden kaldırma)
//                                  + (MSSQL_APP_PASSWORD doluysa) 90 + 09, 12, 17 ve 20 doğrulama
//                                  DİKKAT: 00_veritabani.sql mevcut EIlacDB'yi siler.
//                                  ER diyagramı database/er/ER_Diyagrami.bin dosyasından geri yüklenir.
//   npm run db:guncelle         -> veritabanını silmeden 10, 11, 13, 14, 15, 16, 18, 19, 21, 22, 23, 24, 25, 26, 27, 28 ve 29 scriptlerini uygular
//                                  + (MSSQL_APP_PASSWORD doluysa) 90
//   npm run db:dogrula          -> yalnız 09_dogrulama.sql, 12_dogrulama_doz_takip.sql, 17_dogrulama_yakin_asi.sql
//                                  ve 20_dogrulama_vital_kpi.sql
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { erGeriYukle } from './er-geri-yukle.mjs'

const kok = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dbKlasor = path.join(kok, 'database')

function envOku() {
  const dosya = path.join(kok, '.env')
  const env = {}
  if (fs.existsSync(dosya)) {
    for (const satir of fs.readFileSync(dosya, 'utf8').split(/\r?\n/)) {
      const m = satir.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
      if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '')
    }
  }
  return { ...env, ...process.env }
}

const env = envOku()
const sunucu = env.MSSQL_SERVER || 'localhost'
const kimlik = env.MSSQL_USER ? ['-U', env.MSSQL_USER, '-P', env.MSSQL_PASSWORD || ''] : ['-E']

function calistir(dosya, ekArgs = []) {
  console.log(`\n=== ${dosya}`)
  const sonuc = spawnSync(
    'sqlcmd',
    ['-S', sunucu, ...kimlik, '-C', '-I', '-b', '-f', '65001', '-W', '-i', path.join(dbKlasor, dosya), ...ekArgs],
    { stdio: 'inherit' },
  )
  if (sonuc.error) {
    console.error('sqlcmd çalıştırılamadı. SQL Server komut satırı araçlarının PATH üzerinde olduğundan emin olun.')
    process.exit(1)
  }
  if (sonuc.status !== 0) {
    console.error(`HATA: ${dosya} başarısız (çıkış kodu ${sonuc.status}).`)
    process.exit(sonuc.status ?? 1)
  }
}

const dogrulama = ['09_dogrulama.sql', '12_dogrulama_doz_takip.sql', '17_dogrulama_yakin_asi.sql', '20_dogrulama_vital_kpi.sql']

if (process.argv.includes('--yalniz-dogrula')) {
  for (const dosya of dogrulama) calistir(dosya)
  process.exit(0)
}

const guncelleme = process.argv.includes('--guncelle')
const kurulum = fs
  .readdirSync(dbKlasor)
  .filter((f) => (guncelleme ? /^(1[01345689]|2[1-9])_.+\.sql$/ : /^(0[0-8]|1[01345689]|2[1-9])_.+\.sql$/).test(f))
  .sort()

if (guncelleme) {
  const varMi = spawnSync('sqlcmd', ['-S', sunucu, ...kimlik, '-C', '-b', '-h', '-1', '-W', '-Q',
    "SET NOCOUNT ON; SELECT CASE WHEN DB_ID(N'EIlacDB') IS NULL THEN 0 ELSE 1 END"], { encoding: 'utf8' })
  if (varMi.error || varMi.status !== 0 || !String(varMi.stdout).includes('1')) {
    console.error('EIlacDB bulunamadı. İlk kurulum için: npm run db:kur')
    process.exit(1)
  }
}

for (const dosya of kurulum) calistir(dosya)
if (env.MSSQL_APP_PASSWORD) calistir('90_uygulama_login.sql', ['-v', `UYGULAMA_SIFRE=${env.MSSQL_APP_PASSWORD}`])
erGeriYukle({ sunucu, kimlik })
if (guncelleme) {
  console.log('\nEIlacDB mevcut veriler korunarak güncellendi. Doğrulama: npm run db:dogrula')
  process.exit(0)
}
for (const dosya of dogrulama) calistir(dosya)
console.log('\nEIlacDB kuruldu ve doğrulandı.')
