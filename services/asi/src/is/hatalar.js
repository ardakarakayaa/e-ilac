// Ortak hata türleri ve HTTP eşlemesi (tek kaynak). Gövde biçimi services/takip ile aynıdır:
// { timestamp, path, status, error, kod, mesaj, requestId }

const TURLER = {
  GECERSIZ_ISTEK: 400,
  KIMLIK_YOK: 401,
  YETKI_YOK: 403,
  HASTA_BULUNAMADI: 404,
  ASI_BULUNAMADI: 404,
  KURAL_IHLALI: 409,
  SUNUCU_HATASI: 500,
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

// Veritabanı THROW numaraları (database/16_yakin_asi_ilac_tanima.sql, bölüm B). Mesaj SQL'den aynen taşınır.
const SQL_HATALARI = {
  50030: 'HASTA_BULUNAMADI',
  50110: 'ASI_BULUNAMADI',
  50111: 'YETKI_YOK',
  50112: 'GECERSIZ_ISTEK', // uygulama tarihi kuralı
  50113: 'KURAL_IHLALI', // durum geçişi
}

export function hataCevir(e) {
  if (e instanceof ServisHatasi) return e
  const numara = e?.number ?? e?.originalError?.info?.number
  const kod = SQL_HATALARI[numara]
  if (kod) return new ServisHatasi(kod, e.message)
  return new ServisHatasi('SUNUCU_HATASI', 'Beklenmeyen bir hata oluştu.')
}
