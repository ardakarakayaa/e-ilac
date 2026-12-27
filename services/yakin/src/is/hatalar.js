// Ortak hata türleri ve HTTP eşlemesi (tek kaynak). Gövde biçimi services/takip ile aynıdır:
// { timestamp, path, status, error, kod, mesaj, requestId }

const TURLER = {
  GECERSIZ_ISTEK: 400,
  KIMLIK_YOK: 401,
  YETKI_YOK: 403,
  HASTA_BULUNAMADI: 404,
  YAKIN_BULUNAMADI: 404,
  KULLANICI_BULUNAMADI: 404,
  ILAC_BULUNAMADI: 404,
  ZATEN_YAKIN: 409,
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

// Veritabanı THROW numaraları (database/16_yakin_asi_ilac_tanima.sql, bölüm A). Mesaj SQL'den aynen taşınır.
const SQL_HATALARI = {
  50100: 'HASTA_BULUNAMADI',
  50101: 'YETKI_YOK',
  50102: 'KULLANICI_BULUNAMADI',
  50103: 'KURAL_IHLALI', // hasta kendini yakın ekleyemez
  50104: 'ZATEN_YAKIN',
  50105: 'YAKIN_BULUNAMADI',
  50106: 'GECERSIZ_ISTEK', // ilişki / onay modu değeri
  50107: 'KURAL_IHLALI', // onay modu / son veli kuralı
  50108: 'ILAC_BULUNAMADI',
  50109: 'GECERSIZ_ISTEK', // doz saatleri / tarih kuralı
  50110: 'ILAC_BULUNAMADI',
}

export function hataCevir(e) {
  if (e instanceof ServisHatasi) return e
  const numara = e?.number ?? e?.originalError?.info?.number
  const kod = SQL_HATALARI[numara]
  if (kod) return new ServisHatasi(kod, e.message)
  return new ServisHatasi('SUNUCU_HATASI', 'Beklenmeyen bir hata oluştu.')
}
