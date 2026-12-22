// Dagitik gelistirme ortamini baslatir: kayit defteri (4100), uc eczane stok servisi (4101-4103) ve
// broker olarak IlacRadar (4003, stok kaynagi: uzak). Hepsi 127.0.0.1'de dinler. Ctrl+C hepsini kapatir; eczane servislerinden biri kapanirsa digerleri calismaya devam eder.
// il/ilce degerleri dbo.Eczane'deki yazimla birebir aynidir (database/08_ornek_veri.sql).
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const kok = path.join(path.dirname(fileURLToPath(import.meta.url)))
const KAYIT_PORT = 4100
const ECZANELER = [
  { kod: 'ECZ-34-001', port: 4101, il: 'İstanbul', ilce: 'Kadıköy' },
  { kod: 'ECZ-06-001', port: 4102, il: 'Ankara', ilce: 'Çankaya' },
  { kod: 'ECZ-35-001', port: 4103, il: 'İzmir', ilce: 'Karşıyaka' },
]
const kayitUrl = `http://127.0.0.1:${KAYIT_PORT}`

const surecler = [
  { ad: 'kayit-defteri', dosya: 'kayit/index.js', env: { KAYIT_PORT: String(KAYIT_PORT) } },
  ...ECZANELER.map((e) => ({
    ad: `eczane-${e.kod}`,
    dosya: 'eczane/index.js',
    env: { ECZANE_KODU: e.kod, ECZANE_PORT: String(e.port), ECZANE_IL: e.il, ECZANE_ILCE: e.ilce, REGISTRY_URL: kayitUrl },
  })),
  { ad: 'ilacradar', dosya: 'index.js', env: { RADAR_STOK_KAYNAGI: 'uzak', REGISTRY_URL: kayitUrl } },
]

let kapaniyor = false
const calisanlar = surecler.map((s) => {
  const cocuk = spawn(process.execPath, [path.join(kok, s.dosya)], { env: { ...process.env, ...s.env }, stdio: 'inherit' })
  cocuk.on('exit', (kod, sinyal) => {
    if (kapaniyor) return
    // Eczane servisinin kapanmasi senaryonun parcasidir (broker onu atlar); kayit defteri ve broker olmadan yigin calismaz.
    if (s.ad.startsWith('eczane-')) return console.error(`${s.ad} kapandi (kod: ${kod ?? sinyal}); diger servisler calismaya devam ediyor.`)
    console.error(`${s.ad} beklenmedik sekilde kapandi (kod: ${kod ?? sinyal}); hepsi kapatiliyor.`)
    kapat(1)
  })
  return cocuk
})

function kapat(cikisKodu) {
  kapaniyor = true
  for (const c of calisanlar) if (c.exitCode === null) c.kill()
  setTimeout(() => process.exit(cikisKodu), 500).unref()
}
for (const sinyal of ['SIGINT', 'SIGTERM']) process.on(sinyal, () => kapat(0))
