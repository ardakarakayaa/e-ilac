// MSSQL bağlantısı: havuz + parametreli sorgu yardımcısı. services/takip, services/doz ve services/ilac-radar ile aynı
// yaklaşım: uygulama login'i (eilac_app, rol_uygulama) ile bağlanır; sa veya Windows kimliği kullanılmaz.
//
// Ortam değişkenleri (.env.example ile aynı adlar):
//   MSSQL_SERVER        localhost | host,port | host\instance
//   MSSQL_DATABASE      EIlacDB
//   MSSQL_JDBC_USER     eilac_app (uygulama login'i)
//   MSSQL_JDBC_PASSWORD uygulama login parolası
//   MSSQL_ENCRYPT, MSSQL_TRUST_CERT  yes|no (varsayılan yes; yerel geliştirme sertifikası için)
// Ortam değişkenleri kök .env'den yüklenir; zaten tanımlı olanlar ezilmez.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sql from 'mssql'
import { ServisHatasi } from '../is/hatalar.js'

export { sql }

const kokEnv = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '.env')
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
    throw new ServisHatasi('VERITABANI_YOK', 'Veritabanı ayarları eksik (MSSQL_JDBC_USER / MSSQL_JDBC_PASSWORD).')
  }
  const adres = env.MSSQL_SERVER || 'localhost'
  const [sunucuKismi, port] = adres.split(',')
  const [sunucu, ornek] = sunucuKismi.split(String.fromCharCode(92)) // ters bölü: host\instance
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
        havuzSozu = null // kopan bağlantı: sonraki istek yeniden bağlanır
      })
      return yeni.connect()
    })().catch((e) => {
      havuzSozu = null
      throw baglantiHatasi(e)
    })
  }
  return havuzSozu
}

const BAGLANTI_KODLARI = new Set(['ESOCKET', 'ECONNCLOSED', 'ECONNREFUSED', 'ELOGIN', 'ETIMEOUT', 'ENOTOPEN', 'EINSTLOOKUP'])

// Bağlantı kaynaklı hataları VERITABANI_YOK'a çevirir; iç ayrıntı istemciye gitmez.
export function baglantiHatasi(e) {
  if (e instanceof ServisHatasi) return e
  if (e instanceof sql.ConnectionError || BAGLANTI_KODLARI.has(e?.code)) {
    return new ServisHatasi('VERITABANI_YOK', 'Veritabanına bağlanılamadı.')
  }
  return e
}

// parametreler: { ad: [sql.Int, deger], ... } -> her değer @ad olarak bağlanır (metin birleştirme yok).
// Dönüş: ilk recordset'in satırları; tumKayitKumeleri: true ise tüm recordset'ler (dizi dizisi).
export async function sorgu(metin, parametreler = {}, { tumKayitKumeleri = false } = {}) {
  try {
    const istek = (await havuz()).request()
    for (const [ad, [tip, deger]] of Object.entries(parametreler)) istek.input(ad, tip, deger)
    const sonuc = await istek.query(metin)
    if (tumKayitKumeleri) return sonuc.recordsets ?? []
    return sonuc.recordset ?? []
  } catch (e) {
    throw baglantiHatasi(e)
  }
}

export async function kapat() {
  if (!havuzSozu) return
  const p = await havuzSozu.catch(() => null)
  havuzSozu = null
  await p?.close()
}
