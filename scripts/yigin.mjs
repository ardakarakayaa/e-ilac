// Yerel yığını tek komutla ayağa kaldırır: Node servisleri + gateway + Vite.
// MSSQL'in ayakta olduğu varsayılır. Ctrl+C tüm çocuk süreçleri kapatır.
//   npm run yigin
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const kok = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const windows = process.platform === 'win32'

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
const gatewayPort = Number(env.GATEWAY_PORT || 8080)

{
  const { spawnSync } = await import('node:child_process')
  const kontrol = spawnSync(process.execPath, [path.join(kok, 'scripts', 'yigin-kontrol.mjs')], {
    cwd: kok,
    stdio: 'inherit',
    env: process.env,
  })
  if (kontrol.status !== 0) process.exit(kontrol.status ?? 1)
}

const nodeServisler = [
  { ad: 'doz', klasor: 'services/doz', giris: 'src/index.js', port: Number(env.DOZ_GRPC_PORT || 50051) },
  { ad: 'prospektus', klasor: 'services/prospektus', giris: 'src/index.js', port: Number(env.PROSPEKTUS_PORT || 4002) },
  { ad: 'ilac-radar', klasor: 'services/ilac-radar', giris: 'src/index.js', port: Number(env.RADAR_PORT || 4003) },
  { ad: 'takip', klasor: 'services/takip', giris: 'src/index.js', port: Number(env.TAKIP_PORT || 4004) },
  { ad: 'yakin', klasor: 'services/yakin', giris: 'src/index.js', port: Number(env.YAKIN_PORT || 4005) },
  { ad: 'asi', klasor: 'services/asi', giris: 'src/index.js', port: Number(env.ASI_PORT || 4006) },
  { ad: 'ilac-tanima', klasor: 'services/ilac-tanima', giris: 'src/index.js', port: Number(env.ILAC_TANIMA_PORT || 4007) },
]

function yaz(ad, parca) {
  const metin = parca.toString()
  for (const satir of metin.split(/\r?\n/)) {
    if (satir.length) process.stdout.write(`[${ad}] ${satir}\n`)
  }
}

function portDinleniyor(port) {
  const dene = (host) => new Promise((coz) => {
    const soket = net.connect({ host, port }, () => {
      soket.end()
      coz(true)
    })
    soket.on('error', () => coz(false))
  })
  return Promise.all([dene('127.0.0.1'), dene('::1')]).then((sonuc) => sonuc.some(Boolean))
}

function bagimlilikVar(klasor) {
  return fs.existsSync(path.join(kok, klasor, 'node_modules'))
}

const eksik = nodeServisler.filter((s) => !bagimlilikVar(s.klasor)).map((s) => s.klasor)
if (!bagimlilikVar('frontend')) eksik.push('frontend')
if (eksik.length) {
  console.error(`node_modules yok: ${eksik.join(', ')}.`)
  process.exit(1)
}

const cocuklar = []
let kapaniyor = false

function baslat(ad, komut, args, secenek) {
  const cocuk = spawn(komut, args, {
    cwd: secenek.cwd,
    env: { ...process.env, ...env, ...secenek.env },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    shell: Boolean(secenek.shell),
  })
  cocuk.stdout.on('data', (b) => yaz(ad, b))
  cocuk.stderr.on('data', (b) => yaz(ad, b))
  cocuk.on('exit', (kod, sinyal) => {
    if (kapaniyor) return
    console.error(`[${ad}] kapandı (kod: ${kod ?? sinyal}); yığın durduruluyor.`)
    kapat(1)
  })
  cocuklar.push({ ad, cocuk })
  return cocuk
}

function durdurCocuk(cocuk) {
  if (!cocuk.pid || cocuk.exitCode !== null) return
  if (windows) {
    spawn('taskkill', ['/pid', String(cocuk.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true })
  } else {
    cocuk.kill('SIGTERM')
  }
}

function kapat(cikisKodu) {
  if (kapaniyor) return
  kapaniyor = true
  for (const { cocuk } of cocuklar) durdurCocuk(cocuk)
  setTimeout(() => process.exit(cikisKodu), 800).unref()
}

for (const sinyal of ['SIGINT', 'SIGTERM']) process.on(sinyal, () => kapat(0))

const dolu = []
for (const s of nodeServisler) {
  if (await portDinleniyor(s.port)) dolu.push(`${s.ad} :${s.port}`)
}
if (await portDinleniyor(gatewayPort)) dolu.push(`gateway :${gatewayPort}`)
if (await portDinleniyor(5173)) dolu.push('vite :5173')
if (dolu.length) {
  console.error(`Port dolu: ${dolu.join(', ')}. Önce çalışan süreçleri kapatın.`)
  process.exit(1)
}

console.log('e-İlaç yığını başlıyor (MSSQL ayakta olmalı).')

for (const s of nodeServisler) {
  baslat(s.ad, process.execPath, [s.giris], { cwd: path.join(kok, s.klasor) })
}

const mvnw = path.join(kok, 'gateway', windows ? 'mvnw.cmd' : 'mvnw')
baslat('gateway', mvnw, ['-B', 'spring-boot:run'], {
  cwd: path.join(kok, 'gateway'),
  env: { GATEWAY_PORT: String(gatewayPort) },
  shell: windows,
})

baslat('vite', windows ? 'npm.cmd' : 'npm', ['run', 'dev'], {
  cwd: path.join(kok, 'frontend'),
  env: { GATEWAY_ADRES: `http://127.0.0.1:${gatewayPort}` },
  shell: windows,
})

async function saglikBekle() {
  const bitis = Date.now() + 180000
  let son = null
  while (Date.now() < bitis) {
    try {
      const yanit = await fetch(`http://127.0.0.1:${gatewayPort}/api/health`)
      son = await yanit.json()
      if (son?.durum === 'UP') return son
    } catch {
      son = null
    }
    await new Promise((r) => setTimeout(r, 1500))
  }
  throw new Error(son ? `health ${son.durum}` : 'gateway yanıt vermedi')
}

try {
  const saglik = await saglikBekle()
  console.log(`Yığın hazır. Gateway http://127.0.0.1:${gatewayPort}/api/health durum=${saglik.durum}`)
  console.log('Vite http://localhost:5173  — durdurmak için Ctrl+C')
} catch (e) {
  console.error(`Yığın ayağa kalkmadı: ${e.message}`)
  kapat(1)
}
