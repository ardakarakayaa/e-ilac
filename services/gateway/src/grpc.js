import fs from 'node:fs'
import path from 'node:path'
import grpc from '@grpc/grpc-js'
import protoLoader from '@grpc/proto-loader'
import { projeKok } from './db.js'

const registry = JSON.parse(fs.readFileSync(path.join(projeKok, 'registry', 'hizmetler.json'), 'utf8'))
const dozAdres = registry.hizmetler.find((h) => h.ad === 'DozServisi').adres
const def = protoLoader.loadSync(path.join(projeKok, 'proto', 'doz.proto'), {
  keepCase: true,
  longs: String,
  defaults: true,
})
const proto = grpc.loadPackageDefinition(def).eilac
export const doz = new proto.DozService(dozAdres, grpc.credentials.createInsecure())

export function grpcCagir(yontem, istek) {
  return new Promise((resolve, reject) => {
    doz[yontem](istek, (err, cevap) => {
      if (err) reject(err)
      else resolve(cevap)
    })
  })
}
