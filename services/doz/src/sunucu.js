// gRPC sunucusu (kontrat: proto/doz.proto). Durumsuzdur; kalıcı veri src/veri/depo.js'tedir.
// depo enjekte edilir: gerçek -> src/veri/depo.js, test -> test/sahte-depo.js
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import grpc from '@grpc/grpc-js'
import protoLoader from '@grpc/proto-loader'
import { dozIsleriOlustur, uyariAyarlari } from './is/doz.js'
import { hataCevir } from './is/hatalar.js'

const kok = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
export const PROTO_YOLU = path.join(kok, 'proto', 'doz.proto')
const KORELASYON_DESENI = /^[\w.:-]{1,64}$/

export function protoYukle() {
  const tanim = protoLoader.loadSync(PROTO_YOLU, { keepCase: true, longs: String, defaults: true })
  return grpc.loadPackageDefinition(tanim).eilac
}

export function jsonLog(seviye, alanlar) {
  console.log(JSON.stringify({ zaman: new Date().toISOString(), servis: 'doz', seviye, ...alanlar }))
}

export function sunucuOlustur({ depo, ayarlar = uyariAyarlari(), log = jsonLog }) {
  if (!depo) throw new Error('sunucuOlustur: depo gerekli.')
  const isler = dozIsleriOlustur(depo, ayarlar)
  const proto = protoYukle()

  // Her RPC: korelasyon kimliği + süre logu + tek noktadan hata eşlemesi.
  const sarmala = (islem, fn) => async (call, callback) => {
    const baslangic = Date.now()
    const gelen = call.metadata?.get('x-correlation-id')?.[0]
    const korelasyonId = typeof gelen === 'string' && KORELASYON_DESENI.test(gelen) ? gelen : randomUUID()
    try {
      const cevap = await fn(call.request)
      log('info', { korelasyonId, islem, durum: 'OK', sureMs: Date.now() - baslangic })
      callback(null, cevap)
    } catch (e) {
      const hata = hataCevir(e)
      log(hata.kod === 'SUNUCU_HATASI' ? 'error' : 'warn', {
        korelasyonId,
        islem,
        durum: hata.kod,
        sureMs: Date.now() - baslangic,
        ...(hata !== e ? { hata: e?.message } : {}),
      })
      callback({ code: hata.grpcKodu, details: hata.message, message: hata.message })
    }
  }

  const sunucu = new grpc.Server()
  sunucu.addService(proto.DozService.service, {
    Ping: sarmala('Ping', () => isler.ping()),
    DozAlindi: sarmala('DozAlindi', (istek) => isler.dozAlindi(istek)),
    UyarilariCalistir: sarmala('UyarilariCalistir', () => isler.uyariTuru()),
    DozErtele: sarmala('DozErtele', (istek) => isler.dozErtele(istek)),
    BugunkuDozlar: sarmala('BugunkuDozlar', (istek) => isler.bugunkuDozlar(istek)),
    DozGecmisi: sarmala('DozGecmisi', (istek) => isler.dozGecmisi(istek)),
  })
  return { sunucu, isler }
}

export const VARSAYILAN_HOST = '127.0.0.1'

export function dinlemeAdresi(deger) {
  return typeof deger === 'string' && deger.trim() !== '' ? deger.trim() : VARSAYILAN_HOST
}

// Promise döndürür: dinlenen port (0 verilirse işletim sisteminin atadığı port).
export function dinle(sunucu, port, adres = VARSAYILAN_HOST) {
  return new Promise((coz, reddet) => {
    sunucu.bindAsync(`${adres}:${port}`, grpc.ServerCredentials.createInsecure(), (err, atanan) => {
      if (err) reddet(err)
      else coz(atanan)
    })
  })
}
