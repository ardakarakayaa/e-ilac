// Ortak hata turleri. SOAP (soap:Fault) ve REST (HTTP durum kodu) adaptorleri
// hata eslemesini buradaki tablodan yapar; eslemenin tek kaynagi bu dosyadir.

const TURLER = {
  GECERSIZ_ISTEK: { http: 400, faultKodu: 'soap:Client' },
  KIMLIK_YOK: { http: 401, faultKodu: 'soap:Client' },
  YETKISIZ_ISLEM: { http: 403, faultKodu: 'soap:Client' },
  GECERSIZ_BARKOD: { http: 400, faultKodu: 'soap:Client' },
  ILAC_BULUNAMADI: { http: 404, faultKodu: 'soap:Client' },
  ECZANE_BULUNAMADI: { http: 404, faultKodu: 'soap:Client' },
  HASTA_BULUNAMADI: { http: 404, faultKodu: 'soap:Client' },
  STOK_YOK: { http: 409, faultKodu: 'soap:Client' },
  AYIRTMA_BULUNAMADI: { http: 404, faultKodu: 'soap:Client' },
  AYIRTMA_DURUMU_UYGUN_DEGIL: { http: 409, faultKodu: 'soap:Client' },
  RECETE_KALEM_UYUMSUZ: { http: 409, faultKodu: 'soap:Client' },
  VERITABANI_YOK: { http: 503, faultKodu: 'soap:Server' },
  ECZANE_ERISILEMEZ: { http: 503, faultKodu: 'soap:Server' },
  SUNUCU_HATASI: { http: 500, faultKodu: 'soap:Server' },
}

export class RadarHatasi extends Error {
  constructor(kod, mesaj) {
    super(mesaj)
    const tur = TURLER[kod]
    if (!tur) throw new Error(`Bilinmeyen hata kodu: ${kod}`)
    this.name = 'RadarHatasi'
    this.kod = kod
    this.http = tur.http
    this.faultKodu = tur.faultKodu
  }
}

// Beklenmeyen hatalari istemciye ic ayrinti sizdirmadan SUNUCU_HATASI'na cevirir.
export function hataCevir(e) {
  if (e instanceof RadarHatasi) return e
  return new RadarHatasi('SUNUCU_HATASI', 'Beklenmeyen bir hata olustu.')
}
