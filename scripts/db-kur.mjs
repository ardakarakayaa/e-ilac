// e-İlaç veritabanını MS SQL Server üzerinde sıfırdan kurar (sqlcmd gerekir).
//   npm run db:kur              -> 00..08 + 10 (TİTCK ilaç kataloğu şeması) scriptleri + (MSSQL_APP_PASSWORD doluysa) 90 + 09 doğrulama
//   npm run db:dogrula          -> yalnız 09_dogrulama.sql
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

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

if (process.argv.includes('--yalniz-dogrula')) {
  calistir('09_dogrulama.sql')
  process.exit(0)
}

const kurulum = fs
  .readdirSync(dbKlasor)
  .filter((f) => /^(0[0-8]|10)_.+\.sql$/.test(f))
  .sort()

for (const dosya of kurulum) calistir(dosya)
if (env.MSSQL_APP_PASSWORD) calistir('90_uygulama_login.sql', ['-v', `UYGULAMA_SIFRE=${env.MSSQL_APP_PASSWORD}`])
calistir('09_dogrulama.sql')
console.log('\nEIlacDB kuruldu ve doğrulandı.')
