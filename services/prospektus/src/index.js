import { envYukle, kapat, sorgu, sql } from './db.js'
import { uygulamaOlustur } from './uygulama.js'

envYukle()

const app = uygulamaOlustur({ sorgu, sql })
const port = Number(process.env.PROSPEKTUS_PORT || 4002)
const host = process.env.PROSPEKTUS_HOST?.trim() || '127.0.0.1'
const sunucu = app.listen(port, host, () => {
  console.log(`Prospektüs servisi ${host}:${port}`)
})

function kapan() {
  sunucu.close(() => kapat().finally(() => process.exit(0)))
  setTimeout(() => process.exit(0), 5000).unref()
}
process.on('SIGINT', kapan)
process.on('SIGTERM', kapan)
