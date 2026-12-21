// Ortak hata türleri ve HTTP eşlemesi (tek kaynak). Gövde biçimi services/ilac-radar ile aynıdır:
// { timestamp, path, status, error, kod, mesaj, requestId }

const TURLER = {
  GECERSIZ_ISTEK: 400,
  KIMLIK_YOK: 401,
  YETKI_YOK: 403,
  HASTA_BULUNAMADI: 404,
  RECETE_BULUNAMADI: 404,
  BILDIRIM_BULUNAMADI: 404,
  KURAL_IHLALI: 409,
  SUNUCU_HATASI: 500,
  VERITABANI_YOK: 503,
}

export class TakipHatasi extends Error {
  constructor(kod, mesaj) {
    super(mesaj)
    if (!(kod in TURLER)) throw new Error(`Bilinmeyen hata kodu: ${kod}`)
    this.name = 'TakipHatasi'
    this.kod = kod
    this.http = TURLER[kod]
  }
}

// Veritabanı THROW numaraları (database/11_doz_rapor_takip.sql). Mesaj SQL'den aynen taşınır.
const SQL_HATALARI = {
  50060: 'RECETE_BULUNAMADI',
  50061: 'KURAL_IHLALI', // reçete raporlu değil
  50062: 'YETKI_YOK',
  50063: 'GECERSIZ_ISTEK', // rapor bitiş tarihi kuralı
  50064: 'GECERSIZ_ISTEK', // kontrol tarihi kuralı
}

export function hataCevir(e) {
  if (e instanceof TakipHatasi) return e
  const numara = e?.number ?? e?.originalError?.info?.number
  const kod = SQL_HATALARI[numara]
  if (kod) return new TakipHatasi(kod, e.message)
  return new TakipHatasi('SUNUCU_HATASI', 'Beklenmeyen bir hata oluştu.')
}
