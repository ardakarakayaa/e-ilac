// MSSQL bağlantısı: uygulama login'i (eilac_app, rol_uygulama). PostgreSQL kullanılmaz.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sql from 'mssql'

export { sql }

const kokEnv = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '.env')
let envYuklendi = false
export function envYukle() {
  if (envYuklendi) return
  envYuklendi = true
  try {
    process.loadEnvFile(kokEnv)
  } catch {
    // .env yoksa ortam değişkenleri doğrudan kullanılır
  }
}

export function yapilandirma(env = process.env) {
  const kullanici = env.MSSQL_JDBC_USER
  const parola = env.MSSQL_JDBC_PASSWORD
  if (!kullanici || !parola) {
    const hata = new Error('Veritabanı ayarları eksik (MSSQL_JDBC_USER / MSSQL_JDBC_PASSWORD).')
    hata.kod = 'VERITABANI_YOK'
    throw hata
  }
  const adres = env.MSSQL_SERVER || 'localhost'
  const [sunucuKismi, port] = adres.split(',')
  const [sunucu, ornek] = sunucuKismi.split(String.fromCharCode(92))
  const evet = (deger, varsayilan) => (deger === undefined || deger === '' ? varsayilan : /^(yes|true|1)$/i.test(deger))
  return {
    server: sunucu,
    ...(port ? { port: Number(port) } : {}),
    database: env.MSSQL_DATABASE || 'EIlacDB',
    user: kullanici,
    password: parola,
    options: {
      ...(ornek ? { instanceName: ornek } : {}),
      encrypt: evet(env.MSSQL_ENCRYPT, true),
      trustServerCertificate: evet(env.MSSQL_TRUST_CERT, true),
    },
    connectionTimeout: 5000,
    requestTimeout: 15000,
    pool: { max: 5, min: 0, idleTimeoutMillis: 30000 },
  }
}

let havuzSozu = null

export function havuz() {
  if (!havuzSozu) {
    envYukle()
    havuzSozu = (async () => {
      const yeni = new sql.ConnectionPool(yapilandirma())
      yeni.on('error', () => {
        havuzSozu = null
      })
      return yeni.connect()
    })().catch((e) => {
      havuzSozu = null
      const hata = new Error('Veritabanına bağlanılamadı.')
      hata.kod = 'VERITABANI_YOK'
      hata.neden = e
      throw hata
    })
  }
  return havuzSozu
}

const BAGLANTI_KODLARI = new Set(['ESOCKET', 'ECONNCLOSED', 'ECONNREFUSED', 'ELOGIN', 'ETIMEOUT', 'ENOTOPEN', 'EINSTLOOKUP'])

export async function sorgu(metin, parametreler = {}) {
  try {
    const istek = (await havuz()).request()
    for (const [ad, [tip, deger]] of Object.entries(parametreler)) istek.input(ad, tip, deger)
    const sonuc = await istek.query(metin)
    return sonuc.recordset ?? []
  } catch (e) {
    if (e.kod === 'VERITABANI_YOK') throw e
    if (e instanceof sql.ConnectionError || BAGLANTI_KODLARI.has(e?.code)) {
      const hata = new Error('Veritabanına bağlanılamadı.')
      hata.kod = 'VERITABANI_YOK'
      throw hata
    }
    throw e
  }
}

export async function kapat() {
  if (!havuzSozu) return
  const p = await havuzSozu.catch(() => null)
  havuzSozu = null
  await p?.close()
}
