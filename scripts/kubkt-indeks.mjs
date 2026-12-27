// TİTCK KÜB/KT portalındaki ilaç adı, firma, tarih ve PDF adreslerini dbo.KubKtKaynak'a yazar.
// PDF indirmez. Kullanım: npm run db:kubkt-indeks
import { envYukle, kapat } from '../services/ilac-tanima/src/veri/baglanti.js'
import * as depo from '../services/ilac-tanima/src/veri/depo.js'
import { kubktOlustur } from '../services/ilac-tanima/src/is/kubkt.js'

envYukle()
const kubkt = kubktOlustur({ depo })
try {
  const adet = await kubkt.indeksYenile()
  console.log(`KÜB/KT indeksi yazıldı: ${adet} kayıt. PDF'ler ilaç ilk açıldığında alınır.`)
} catch (e) {
  console.error(`KÜB/KT indeksi alınamadı: ${e.message}`)
  process.exitCode = 1
} finally {
  await kapat()
}
