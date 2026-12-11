// Eczane stogu kaynagi. Tasarim karari: stok verisinin sahibi eczane servisidir (docs/ILACRADAR.md);
// merkezi veritabaninda tutulmaz. Eczane servisleri ayri servis olana kadar bu modul onlari
// simule eder: data/stoklar.json (eczane kodu -> barkod -> adet, ornek degerler).
// Eczane servisleri geldiginde yalniz bu modul eczane SOAP cagrisina cevrilir.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dosya = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'data', 'stoklar.json')
const { _aciklama, ...stoklar } = JSON.parse(fs.readFileSync(dosya, 'utf8'))

// Eczanenin kendi bildirdigi (ayirtmalar dusulmemis) stok adedi.
export function eczaneStogu(eczaneKodu, barkod) {
  return stoklar[eczaneKodu]?.[barkod] ?? 0
}
