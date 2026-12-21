// Ortak hata türleri ve HTTP eşlemesi (tek kaynak). Gövde biçimi services/takip ile aynıdır:
// { timestamp, path, status, error, kod, mesaj, requestId }

const TURLER = {
  GECERSIZ_ISTEK: 400,
  GECERSIZ_BARKOD: 400,
  KIMLIK_YOK: 401,
  YETKI_YOK: 403,
  ILAC_BULUNAMADI: 404,
  PROSPEKTUS_YOK: 404,
  DESTEKLENMEYEN_GORSEL: 415,
  TANINAMADI: 422,
  SUNUCU_HATASI: 500,
  AI_HATASI: 502,
  AI_KAPALI: 503,
  VERITABANI_YOK: 503,
}

export class ServisHatasi extends Error {
  constructor(kod, mesaj) {
    super(mesaj)
    if (!(kod in TURLER)) throw new Error(`Bilinmeyen hata kodu: ${kod}`)
    this.name = 'ServisHatasi'
    this.kod = kod
    this.http = TURLER[kod]
  }
}

// Veritabanı THROW numaraları (database/16_yakin_asi_ilac_tanima.sql, bölüm C). Mesaj SQL'den aynen taşınır.
const SQL_HATALARI = {
  50120: 'YETKI_YOK',
  50121: 'ILAC_BULUNAMADI',
  50122: 'GECERSIZ_ISTEK',
}

export function hataCevir(e) {
  if (e instanceof ServisHatasi) return e
  const numara = e?.number ?? e?.originalError?.info?.number
  const kod = SQL_HATALARI[numara]
  if (kod) return new ServisHatasi(kod, e.message)
  return new ServisHatasi('SUNUCU_HATASI', 'Beklenmeyen bir hata oluştu.')
}
