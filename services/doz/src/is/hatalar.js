// Ortak hata türleri. gRPC durum kodu eşlemesinin tek kaynağı bu dosyadır.
// Gateway (DozController.httpHatasi) gRPC kodunu HTTP'ye çevirir:
//   INVALID_ARGUMENT / FAILED_PRECONDITION -> 400, NOT_FOUND -> 404, PERMISSION_DENIED -> 403,
//   ABORTED -> 409, UNAVAILABLE -> 503, diğerleri -> 502.
import grpc from '@grpc/grpc-js'

const TURLER = {
  GECERSIZ_ISTEK: grpc.status.INVALID_ARGUMENT,
  DOZ_BULUNAMADI: grpc.status.NOT_FOUND,
  HASTA_BULUNAMADI: grpc.status.NOT_FOUND,
  YETKI_YOK: grpc.status.PERMISSION_DENIED,
  KURAL_IHLALI: grpc.status.FAILED_PRECONDITION,
  CAKISMA: grpc.status.ABORTED,
  VERITABANI_YOK: grpc.status.UNAVAILABLE,
  SUNUCU_HATASI: grpc.status.INTERNAL,
}

export class DozHatasi extends Error {
  constructor(kod, mesaj) {
    super(mesaj)
    if (!(kod in TURLER)) throw new Error(`Bilinmeyen hata kodu: ${kod}`)
    this.name = 'DozHatasi'
    this.kod = kod
    this.grpcKodu = TURLER[kod]
  }
}

// Veritabanı THROW numaraları (database/05_sakli_yordamlar.sql, database/11_doz_rapor_takip.sql).
// Mesaj SQL'den aynen (Türkçe, kullanıcıya yönelik) taşınır.
const SQL_HATALARI = {
  50013: 'KURAL_IHLALI', // yetersiz stok
  50020: 'DOZ_BULUNAMADI',
  50021: 'YETKI_YOK',
  50022: 'KURAL_IHLALI', // doz zaten işlenmiş
  50023: 'KURAL_IHLALI', // çok erken işaretleme
  50050: 'GECERSIZ_ISTEK',
  50051: 'GECERSIZ_ISTEK',
  50052: 'KURAL_IHLALI', // saatine çok varken erteleme
  50053: 'KURAL_IHLALI', // toplam erteleme üst sınırı
  50054: 'KURAL_IHLALI', // sonraki dozu geçen erteleme
  50055: 'CAKISMA',
  50056: 'GECERSIZ_ISTEK', // gelecekteki alım zamanı
}

// Beklenmeyen hataları istemciye iç ayrıntı sızdırmadan SUNUCU_HATASI'na çevirir.
export function hataCevir(e) {
  if (e instanceof DozHatasi) return e
  const numara = e?.number ?? e?.originalError?.info?.number
  const kod = SQL_HATALARI[numara]
  if (kod) return new DozHatasi(kod, e.message)
  return new DozHatasi('SUNUCU_HATASI', 'Beklenmeyen bir hata oluştu.')
}
