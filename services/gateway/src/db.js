import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import pg from 'pg'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
dotenv.config({ path: path.join(root, '.env') })

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
pool.on('connect', (client) => {
  client.query("SET TIME ZONE 'Europe/Istanbul'")
})

export const projeKok = root
