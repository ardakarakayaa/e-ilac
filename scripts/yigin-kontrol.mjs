// Yığın başlamadan önce .env, bağımlılık, veritabanı ve TİTCK kataloğunu denetler.
//   node scripts/yigin-kontrol.mjs
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const kok = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const windows = process.platform === 'win32'
const npm = windows ? 'npm.cmd' : 'npm'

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

function hata(mesaj) {
  console.error(mesaj)
  process.exit(1)
}

function uyar(mesaj) {
  console.warn(mesaj)
}

const klasorler = [
  'frontend',
  'services/doz',
  'services/prospektus',
  'services/ilac-radar',
  'services/takip',
  'services/yakin',
  'services/asi',
  'services/ilac-tanima',
]

if (!fs.existsSync(path.join(kok, '.env'))) {
  hata('.env yok. Kökteki .env.example dosyasını .env olarak kopyalayın; JWT, MSSQL ve GEMINI_API_KEY buradan okunur.')
}

const env = envOku()

for (const klasor of klasorler) {
  if (fs.existsSync(path.join(kok, klasor, 'node_modules'))) continue
  console.log(`Bağımlılık kuruluyor: ${klasor}`)
  const sonuc = spawnSync(npm, ['ci'], {
    cwd: path.join(kok, klasor),
    stdio: 'inherit',
    shell: windows,
  })
  if (sonuc.status !== 0) hata(`${klasor} içinde npm ci başarısız.`)
}

const sunucu = env.MSSQL_SERVER || 'localhost'
const kimlik = env.MSSQL_USER ? ['-U', env.MSSQL_USER, '-P', env.MSSQL_PASSWORD || ''] : ['-E']

function sqlcmd(sorgu) {
  const sonuc = spawnSync(
    'sqlcmd',
    ['-S', sunucu, ...kimlik, '-C', '-h', '-1', '-W', '-Q', sorgu],
    { encoding: 'utf8' },
  )
  if (sonuc.error) {
    hata('sqlcmd çalıştırılamadı. SQL Server komut satırı araçlarını kurun: winget install Microsoft.Sqlcmd')
  }
  return sonuc
}

const dbVar = sqlcmd("SET NOCOUNT ON; SELECT CASE WHEN DB_ID(N'EIlacDB') IS NULL THEN 0 ELSE 1 END")
if (dbVar.status !== 0 || !String(dbVar.stdout).includes('1')) {
  hata('EIlacDB yok veya SQL Server kapalı. MSSQL açıkken: npm run db:kur  (mevcut kurulum için npm run db:guncelle)')
}

function sayiOku(sorgu) {
  const sonuc = sqlcmd(sorgu)
  if (sonuc.status !== 0) return null
  const m = String(sonuc.stdout).match(/-?\d+/)
  return m ? Number(m[0]) : null
}

const ilacSayisi = sayiOku('SET NOCOUNT ON; SELECT COUNT(*) FROM EIlacDB.dbo.Ilac')
const belgeSayisi = sayiOku('SET NOCOUNT ON; SELECT COUNT(*) FROM EIlacDB.dbo.ProspektusBelge')
const xlsxAday = [
  path.join(kok, 'scripts', 'sgk_ilac.xlsx'),
  path.join(kok, 'scripts', 'sqk_ilac.xlsx'),
  path.join(kok, 'sgk_ilac.xlsx'),
  path.join(kok, 'sqk_ilac.xlsx'),
]
const xlsx = xlsxAday.find((yol) => fs.existsSync(yol))

function pythonKomut() {
  for (const ad of windows ? ['py', 'python'] : ['python3', 'python']) {
    const args = ad === 'py' ? ['-3', '--version'] : ['--version']
    const sonuc = spawnSync(ad, args, { encoding: 'utf8', shell: windows })
    if (sonuc.status === 0) return ad
  }
  return null
}

if (ilacSayisi !== null && ilacSayisi <= 20) {
  if (!xlsx) {
    uyar('TİTCK ilaç listesi aktarılmamış. scripts/sgk_ilac.xlsx koyup: pip install -r scripts/requirements-titck.txt && npm run db:ilac-aktar')
  } else {
    const py = pythonKomut()
    if (!py) {
      uyar('TİTCK listesi var ama Python yok. Katalog demo ilaçlarla kalır. Python kurup npm run db:ilac-aktar çalıştırın.')
    } else {
      console.log('TİTCK ilaç kataloğu demo boyutta; sgk_ilac.xlsx aktarılıyor...')
      const pyArgs = py === 'py' ? ['-3', path.join(kok, 'scripts', 'import_titck_ilac.py')] : [path.join(kok, 'scripts', 'import_titck_ilac.py')]
      const aktar = spawnSync(py, pyArgs, { cwd: kok, stdio: 'inherit', shell: windows, env: { ...process.env, ...env } })
      if (aktar.status !== 0) {
        uyar('TİTCK aktarımı tamamlanamadı. pip install -r scripts/requirements-titck.txt ve ODBC Driver 17/18 gerekir.')
      }
    }
  }
}

if (!String(env.GEMINI_API_KEY || '').trim() && !String(env.ANTHROPIC_API_KEY || '').trim()) {
  uyar('GEMINI_API_KEY boş. Barkod/karekod çalışır; fotoğraftan tanıma kapalı kalır. Anahtar yalnız .env içine yazılır.')
}

if (belgeSayisi === 0) {
  uyar('dbo.ProspektusBelge boş. İlaç ilk açıldığında TİTCK KT metni alınır; indeks için npm run db:kubkt-indeks. ADMIN yüklemesi yedek yoldur.')
}

const gatewayPort = env.GATEWAY_PORT || '8080'
const envLocal = path.join(kok, 'frontend', '.env.local')
if (!fs.existsSync(envLocal) && gatewayPort !== '8080') {
  fs.writeFileSync(envLocal, `GATEWAY_ADRES=http://localhost:${gatewayPort}\n`, 'utf8')
  console.log(`frontend/.env.local yazıldı: GATEWAY_ADRES=http://localhost:${gatewayPort}`)
}

console.log(`Kontrol tamam. İlaç kataloğu: ${ilacSayisi ?? '?'}  resmi belge: ${belgeSayisi ?? '?'}`)
