// Aşı takvimi (AsiServisi, gateway /api/asi/**)
//   GET /api/asi/takvim          -> ulusal 2026 takvim (herkese açık)
//   GET /api/asi/cocuklarim      -> { cocuklar: [{ hastaId, adSoyad, yas, ozet }] }
//   GET /api/asi/hasta/{hastaId} -> { tur: 'COCUK', hasta, ozet, donemler: [{ asilar: [...] }] }
//                                   ya da { tur: 'ERISKIN', oneriler } (18 yaş ve üzeri)
//   POST /api/asi/hasta/{hastaId}/asi/{asiKaydiId}/uygulandi
//   POST /api/asi/hasta/{hastaId}/asi/{asiKaydiId}/geri-al
import { apiGet, apiPost, seciliHastaId } from './istemci'
import { yukle } from './kaynak'
import { asilar as ornekAsilar } from '../veri/ornek'

function ozetCikar(kayitlar) {
  const say = (d) => kayitlar.filter((k) => k.takipDurumu === d).length
  const vadesiGelen = kayitlar.filter((k) => k.takipDurumu === 'YAPILDI' || k.takipDurumu === 'GECIKTI').length
  return {
    toplam: kayitlar.length, yapildi: say('YAPILDI'), geciken: say('GECIKTI'),
    yaklasan: say('YAKLASIYOR'), planlanan: say('PLANLANDI'),
    vadesiGelenTamamlanmaYuzdesi: vadesiGelen ? Math.round((1000 * say('YAPILDI')) / vadesiGelen) / 10 : null,
  }
}

export const cocuklarim = () => apiGet('/api/asi/cocuklarim')

export const ulusalAsiTakvimiGetir = () => apiGet('/api/asi/takvim')

export const asiTakviminiGetir = (hastaId) =>
  yukle(
    async () => {
      const { cocuklar = [] } = await apiGet('/api/asi/cocuklarim').catch(() => ({ cocuklar: [] }))
      let id = hastaId || seciliHastaId()
      if (!id) id = cocuklar[0]?.hastaId
      if (!id) return { tur: 'YOK', hasta: null, liste: [], ozet: ozetCikar([]), cocuklar, oneriler: null }
      const y = await apiGet(`/api/asi/hasta/${encodeURIComponent(id)}`)
      if (y.tur !== 'COCUK') {
        return { tur: y.tur, hasta: y.hasta, liste: [], ozet: ozetCikar([]), cocuklar, oneriler: y.oneriler ?? null }
      }
      const liste = (y.donemler ?? []).flatMap((d) => d.asilar)
      return { tur: 'COCUK', hasta: y.hasta, liste, ozet: y.ozet ?? ozetCikar(liste), cocuklar, oneriler: null }
    },
    () => ({ tur: 'COCUK', hasta: { adSoyad: 'Deniz Demir (örnek)', hastaId: 0 }, liste: ornekAsilar, ozet: ozetCikar(ornekAsilar), cocuklar: [], oneriler: null }),
  )

export const asiUygulandi = (hastaId, asiKaydiId, uygulananTarih, kurum) =>
  apiPost(`/api/asi/hasta/${encodeURIComponent(hastaId)}/asi/${encodeURIComponent(asiKaydiId)}/uygulandi`, {
    uygulananTarih,
    ...(kurum ? { kurum } : {}),
  })

export const asiGeriAl = (hastaId, asiKaydiId) =>
  apiPost(`/api/asi/hasta/${encodeURIComponent(hastaId)}/asi/${encodeURIComponent(asiKaydiId)}/geri-al`)
