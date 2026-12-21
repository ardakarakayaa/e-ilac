// Randevular: GET /api/randevular?hastaId=… (Recete.KontrolTarihi + ileride Randevu tablosu).
// Uç henüz hazır değilse ya da giriş yapılmadıysa örnek veriye düşülür.
import { apiGet, oturumVar, seciliHastaId } from './istemci'
import { randevular as ornekRandevular } from '../veri/ornek'

// Alan adları kesinleşene kadar camelCase / PascalCase ikisi de kabul edilir.
const al = (o, ...adlar) => adlar.map((a) => o[a]).find((v) => v !== undefined && v !== null)

export function randevuDuzenle(r) {
  const tarih = String(al(r, 'tarih', 'Tarih', 'kontrolTarihi', 'KontrolTarihi', 'randevuTarihi', 'RandevuTarihi') ?? '')
  const saat = al(r, 'saat', 'Saat')
  return {
    id: al(r, 'randevuId', 'RandevuId', 'id', 'receteId', 'ReceteId') ?? `${tarih}-${Math.random()}`,
    tarih: saat && tarih.length === 10 ? `${tarih}T${String(saat).slice(0, 5)}` : tarih,
    saatVar: !!saat || tarih.length > 10,
    kalanGun: al(r, 'kalanGun', 'KalanGun', 'kontrolKalanGun', 'KontrolKalanGun'),
    durum: al(r, 'durum', 'Durum', 'kontrolDurumu', 'KontrolDurumu') ?? 'PLANLANDI',
    hasta: al(r, 'hastaAdSoyad', 'HastaAdSoyad', 'hasta', 'Hasta'),
    doktor: al(r, 'doktorAdSoyad', 'DoktorAdSoyad', 'doktor', 'Doktor', 'DoktorAd'),
    brans: al(r, 'brans', 'Brans'),
    kurum: al(r, 'kurum', 'Kurum', 'hastane', 'Hastane'),
    receteNo: al(r, 'receteNo', 'ReceteNo'),
    not: al(r, 'not', 'Not', 'notlar', 'Notlar'),
  }
}

export async function randevulariGetir() {
  if (oturumVar()) {
    try {
      const id = seciliHastaId()
      const yanit = await apiGet(`/api/randevular${id ? `?hastaId=${encodeURIComponent(id)}` : ''}`)
      const liste = Array.isArray(yanit) ? yanit : (yanit?.randevular ?? yanit?.veri ?? [])
      return { kaynak: 'sunucu', liste: liste.map(randevuDuzenle) }
    } catch (e) {
      return { kaynak: 'ornek', neden: e.durum === 401 ? 'Oturum süresi dolmuş' : 'Randevu ucu yanıt vermedi', liste: ornekRandevular.map(randevuDuzenle) }
    }
  }
  return { kaynak: 'ornek', neden: 'Giriş yapılmadı', liste: ornekRandevular.map(randevuDuzenle) }
}
