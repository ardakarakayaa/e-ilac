import path from 'node:path'
import { fileURLToPath } from 'node:url'
import grpc from '@grpc/grpc-js'
import protoLoader from '@grpc/proto-loader'
import { pool } from './db.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const def = protoLoader.loadSync(path.join(root, 'proto', 'doz.proto'), {
  keepCase: true,
  longs: String,
  defaults: true,
})
const proto = grpc.loadPackageDefinition(def).eilac

function mesaj(err) {
  return err?.message || String(err)
}

const service = {
  Ping(_call, callback) {
    callback(null, { durum: 'hazir' })
  },
  async DozAlindi(call, callback) {
    const { doz_id, isaretleyen_id, zaman_iso } = call.request
    try {
      const result = await pool.query(
        'CALL sp_doz_alindi($1::bigint, $2::bigint, $3::timestamptz, NULL, NULL, NULL)',
        [doz_id, isaretleyen_id, zaman_iso]
      )
      const row = result.rows[0] || {}
      callback(null, {
        durum: row.p_durum || '',
        kaydirilan: Number(row.p_kaydirilan || 0),
        mesaj: row.p_mesaj || '',
      })
    } catch (err) {
      callback({ code: grpc.status.FAILED_PRECONDITION, message: mesaj(err) })
    }
  },
  async UyarilariCalistir(_call, callback) {
    try {
      const result = await pool.query('CALL sp_kacirilan_uyarilar(NULL)')
      callback(null, { yeni: Number(result.rows[0]?.p_yeni || 0) })
    } catch (err) {
      callback({ code: grpc.status.INTERNAL, message: mesaj(err) })
    }
  },
}

const server = new grpc.Server()
server.addService(proto.DozService.service, service)
const port = process.env.DOZ_GRPC_PORT || '50051'
server.bindAsync(`0.0.0.0:${port}`, grpc.ServerCredentials.createInsecure(), (err) => {
  if (err) {
    console.error(err)
    process.exit(1)
  }
  console.log(`Doz gRPC ${port}`)
})
