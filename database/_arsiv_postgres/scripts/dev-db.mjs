import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import EmbeddedPostgres from 'embedded-postgres'
import { runSqlFile } from './sql-runner.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dataDir = path.join(root, '.pgdata')
const port = Number(process.env.PGPORT || 5433)

export async function startDb() {
  fs.mkdirSync(dataDir, { recursive: true })
  const embedded = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: 'postgres',
    password: 'postgres',
    port,
    persistent: true,
  })

  const marker = path.join(dataDir, 'PG_VERSION')
  if (!fs.existsSync(marker)) {
    await embedded.initialise()
  }
  await embedded.start()

  const admin = new pg.Client({
    host: '127.0.0.1',
    port,
    user: 'postgres',
    password: 'postgres',
    database: 'postgres',
  })
  await admin.connect()
  const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', ['eilac'])
  if (exists.rowCount === 0) await admin.query('CREATE DATABASE eilac')
  await admin.end()

  const db = new pg.Client({
    host: '127.0.0.1',
    port,
    user: 'postgres',
    password: 'postgres',
    database: 'eilac',
  })
  await db.connect()
  const ready = await db.query("SELECT to_regclass('public.kullanici') AS tablo")
  if (!ready.rows[0].tablo) {
    const dir = path.join(root, 'database')
    const files = fs.readdirSync(dir).filter((name) => name.endsWith('.sql')).sort()
    for (const name of files) {
      process.stdout.write(`sql ${name}\n`)
      await runSqlFile(db, path.join(dir, name))
    }
  }
  await db.end()
  console.log(`PostgreSQL hazır: 127.0.0.1:${port} / eilac`)
  return embedded
}

const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (invoked) {
  const embedded = await startDb()
  const stop = async () => {
    await embedded.stop()
    process.exit(0)
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
}
