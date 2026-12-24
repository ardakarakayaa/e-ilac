// Randevular (gateway: IstemciVeriController)
//   GET  /api/randevular?hastaId=      -> { hastaId, mhrsUrl, randevular: [...] }
//   POST /api/randevular               -> MHRS'de alınan randevuyu kaydeder
//   POST /api/randevular/{id}/iptal
// Liste iki kaynaktan gelir: Tur=KONTROL (reçete kontrol tarihi, saatsiz) ve Tur=RANDEVU (dbo.Randevu).
import { apiGet, apiPost, seciliHastaId } from './istemci'
import { yukle } from './kaynak'
import { randevular as ornekRandevular } from '../veri/ornek'

export const MHRS_ADRES = 'https://www.mhrs.gov.tr/'

export function randevuDuzenle(r) {
  return {
    id: r.randevuAnahtari ?? `${r.tur}-${r.randevuId ?? r.receteId}`,
    randevuId: r.randevuId,
    tur: r.tur,
    tarih: r.saat ? `${r.tarih}T${r.saat}` : r.tarih,
    saat: r.saat,
    kalanGun: r.kalanGun,
    durum: r.durum,
    hasta: r.hastaAdSoyad,
    doktor: r.doktorAdSoyad,
    brans: r.brans,
    kurum: r.kurum,
    receteNo: r.receteNo,
    not: r.notlar,
    kaynak: r.kaynak,
    iptalEdilebilir: !!r.iptalEdilebilir,
  }
}

export const randevulariGetir = () =>
  yukle(
    async () => {
      const id = seciliHastaId()
      const y = await apiGet(`/api/randevular${id ? `?hastaId=${encodeURIComponent(id)}` : ''}`)
      return { liste: (y.randevular ?? []).map(randevuDuzenle), mhrsUrl: y.mhrsUrl ?? MHRS_ADRES }
    },
    () => ({ liste: ornekRandevular.map(randevuDuzenle), mhrsUrl: MHRS_ADRES }),
  )

// govde: { hastaId, tarih: 'YYYY-MM-DD', saat: 'HH:mm', hastane, brans, doktorAdSoyad?, notlar? }
export const randevuKaydet = (govde) => apiPost('/api/randevular', govde).then(randevuDuzenle)
export const randevuIptal = (randevuId) => apiPost(`/api/randevular/${randevuId}/iptal`).then(randevuDuzenle)
