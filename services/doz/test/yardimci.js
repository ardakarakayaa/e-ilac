// Test yardımcısı: sahte depo ile gerçek gRPC sunucusu başlatır ve aynı proto'dan istemci üretir.
import grpc from '@grpc/grpc-js'
import { dinle, protoYukle, sunucuOlustur } from '../src/sunucu.js'

export async function sunucuBaslat(depo, { ayarlar, loglar = [] } = {}) {
  const { sunucu } = sunucuOlustur({
    depo,
    ayarlar: ayarlar ?? { onceDakika: 5, toleransDakika: 30, uyariAraligiDakika: 15, maxUyari: 3 },
    log: (seviye, alanlar) => loglar.push({ seviye, ...alanlar }),
  })
  const port = await dinle(sunucu, 0, '127.0.0.1')
  const proto = protoYukle()
  const istemci = new proto.DozService(`127.0.0.1:${port}`, grpc.credentials.createInsecure())

  // istemci.Metot(istek) -> Promise; hata durumunda { code, details } ile reddeder.
  const cagir = (metot, istek = {}, metadata = new grpc.Metadata()) =>
    new Promise((coz, reddet) => {
      istemci[metot](istek, metadata, (err, cevap) => (err ? reddet(err) : coz(cevap)))
    })

  async function kapat() {
    istemci.close()
    await new Promise((coz) => sunucu.tryShutdown(coz))
  }
  return { cagir, kapat, loglar }
}

export { grpc }
