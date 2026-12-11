// MSSQL baglantisi: havuz + parametreli sorgu yardimcisi. Uygulama login'i (eilac_app, rol_uygulama)
// ile baglanir; sa veya Windows kimligi kullanilmaz. Parola loglanmaz/yazdirilmaz.
//
// Ortam degiskenleri (.env.example ile ayni adlar):
//   MSSQL_SERVER        localhost | host,port | host\instance
//   MSSQL_DATABASE      EIlacDB
//   MSSQL_JDBC_USER     eilac_app (uygulama login'i)
//   MSSQL_JDBC_PASSWORD uygulama login parolasi
//   MSSQL_ENCRYPT, MSSQL_TRUST_CERT  yes|no (varsayilan yes; yerel gelistirme sertifikasi icin)
// Ortam degiskenleri .env'den (kok klasor) yuklenir; zaten tanimli olanlar ezilmez.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sql from 'mssql'
import { RadarHatasi } from '../is/hatalar.js'

export { sql }

const kokEnv = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '.env')
let envYuklendi = false
function envYukle() {
  if (envYuklendi) return
  envYuklendi = true
  try {
    process.loadEnvFile(kokEnv)
  } catch {
    // .env yoksa ortam degiskenleri dogrudan kullanilir
  }
}

export function yapilandirma(env = process.env) {
  const kullanici = env.MSSQL_JDBC_USER
  const parola = env.MSSQL_JDBC_PASSWORD
  if (!kullanici || !parola) {
    throw new RadarHatasi('VERITABANI_YOK', 'Veritabani ayarlari eksik (MSSQL_JDBC_USER / MSSQL_JDBC_PASSWORD).')
  }
  const adres = env.MSSQL_SERVER || 'localhost'
  const [sunucuKismi, port] = adres.split(',')
  const [sunucu, ornek] = sunucuKismi.split(String.fromCharCode(92)) // ters bol: host\instance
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
    requestTimeout: 10000,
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
        havuzSozu = null // kopan baglanti: sonraki istek yeniden baglanir
      })
      return yeni.connect()
    })().catch((e) => {
      havuzSozu = null
      throw baglantiHatasi(e)
    })
  }
  return havuzSozu
}

const BAGLANTI_KODLARI = new Set(['ESOCKET', 'ECONNCLOSED', 'ECONNREFUSED', 'ELOGIN', 'ETIMEOUT', 'ENOTOPEN', 'ETIMEOUT', 'EINSTLOOKUP'])

// Baglanti kaynakli hatalari VERITABANI_YOK'a cevirir; ic ayrinti istemciye gitmez.
export function baglantiHatasi(e) {
  if (e instanceof RadarHatasi) return e
  if (e instanceof sql.ConnectionError || BAGLANTI_KODLARI.has(e?.code)) {
    return new RadarHatasi('VERITABANI_YOK', 'Veritabanina baglanilamadi.')
  }
  return e
}

// parametreler: { ad: [sql.NVarChar(40), deger], ... } -> her deger @ad olarak baglanir (string birlestirme yok).
// Donus: recordset satirlari.
export async function sorgu(metin, parametreler = {}, kaynak = null) {
  try {
    const istek = (kaynak ?? (await havuz())).request()
    for (const [ad, [tip, deger]] of Object.entries(parametreler)) istek.input(ad, tip, deger)
    const sonuc = await istek.query(metin)
    return sonuc.recordset ?? []
  } catch (e) {
    throw baglantiHatasi(e)
  }
}

// Transaction icinde calisir; fn(tx) icindeki sorgular `sorgu(metin, par, tx)` ile calisir.
export async function islemIcinde(fn) {
  let tx
  try {
    tx = new sql.Transaction(await havuz())
    await tx.begin()
  } catch (e) {
    throw baglantiHatasi(e)
  }
  try {
    const sonuc = await fn(tx)
    await tx.commit()
    return sonuc
  } catch (e) {
    try {
      await tx.rollback()
    } catch {
      // rollback basarisizsa asil hata onemlidir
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
