// İş katmanı: çocuk aşı takvimi (2026), ebeveyn takibi, işaretleme ve hatırlatmalar.
// Takvim üretimi ve yetki kuralları SQL'dedir (dbo.sp_AsiTakvimiOlustur, dbo.fn_AsiYazmaYetkisi,
// dbo.sp_AsiUygulandiIsaretle, dbo.sp_AsiBildirimleriUret - database/16_yakin_asi_ilac_tanima.sql).
import { ServisHatasi } from './hatalar.js'
import { kimlik, metin, tarih, trTarih } from './dogrula.js'
import { ERISKIN_2026, TAKVIM_2026, donemEtiketi, dozListesi } from './takvim2026.js'

export const AYAR = {
  servisAdi: 'AsiServisi',
  logAdi: 'asi',
  sahip: 'Atanmadi',
  govdeSiniri: () => 16 * 1024,
}

const COCUK_YAS_SINIRI = 18
const SIRA = { GECIKTI: 0, YAKLASIYOR: 1, PLANLANDI: 2, YAPILDI: 3, ATLANDI: 4 }

export function kayitEtiketi(k) {
  const doz = `${k.asiAd} (${k.dozEtiketi ?? k.dozSirasi})`
  switch (k.takipDurumu) {
    case 'YAPILDI':
      return `${doz}: ${trTarih(k.uygulananTarih)} tarihinde yapıldı${k.uygulayanKurum ? ` (${k.uygulayanKurum})` : ''}.`
    case 'GECIKTI':
      return `${doz}: ${-k.kalanGun} gündür gecikmede (planlanan ${trTarih(k.planlananTarih)}).`
    case 'YAKLASIYOR':
      return `${doz}: ${k.kalanGun === 0 ? 'bugün' : `${k.kalanGun} gün sonra`} (${trTarih(k.planlananTarih)}).`
    case 'ATLANDI':
      return `${doz}: atlandı.`
    default:
      return `${doz}: ${trTarih(k.planlananTarih)}.`
  }
}

// Kayıtlardan ebeveyn özeti: kaç aşı yapıldı, geciken, yaklaşan ve sıradaki aşı.
export function asiOzeti(kayitlar, adSoyad) {
  const say = (d) => kayitlar.filter((k) => k.takipDurumu === d).length
  const vadesiGelen = kayitlar.filter((k) => k.kalanGun <= 0 || k.takipDurumu === 'YAPILDI')
  const yapildi = say('YAPILDI')
  const geciken = kayitlar.filter((k) => k.takipDurumu === 'GECIKTI').sort((a, b) => a.kalanGun - b.kalanGun)
  const siradaki =
    geciken[0] ??
    kayitlar.filter((k) => ['YAKLASIYOR', 'PLANLANDI'].includes(k.takipDurumu)).sort((a, b) => a.kalanGun - b.kalanGun)[0] ??
    null
  const ozet = {
    toplam: kayitlar.length,
    yapildi,
    geciken: geciken.length,
    yaklasan: say('YAKLASIYOR'),
    planlanan: say('PLANLANDI'),
    vadesiGelenTamamlanmaYuzdesi: vadesiGelen.length ? Math.round((1000 * yapildi) / vadesiGelen.length) / 10 : null,
    siradaki: siradaki
      ? {
          asiKaydiId: siradaki.asiKaydiId,
          asiAd: siradaki.asiAd,
          dozEtiketi: siradaki.dozEtiketi,
          planlananTarih: siradaki.planlananTarih,
          kalanGun: siradaki.kalanGun,
          takipDurumu: siradaki.takipDurumu,
        }
      : null,
  }
  const parcalar = [`${adSoyad}: ${ozet.toplam} aşıdan ${yapildi} tanesi yapıldı`]
  if (geciken.length) parcalar.push(`${geciken.length} aşı gecikmede (${geciken.map((k) => `${k.asiAd} ${k.dozEtiketi ?? ''}`.trim()).join(', ')})`)
  else if (siradaki) parcalar.push(`sıradaki: ${siradaki.asiAd} ${siradaki.dozEtiketi ?? ''} - ${trTarih(siradaki.planlananTarih)}`.replace('  ', ' '))
  ozet.metin = parcalar.join('; ') + '.'
  return ozet
}

export function uyarilar(kayitlar) {
  return kayitlar
    .filter((k) => k.takipDurumu === 'GECIKTI' || k.takipDurumu === 'YAKLASIYOR')
    .sort((a, b) => SIRA[a.takipDurumu] - SIRA[b.takipDurumu] || a.kalanGun - b.kalanGun)
    .map((k) => ({
      kod: k.takipDurumu === 'GECIKTI' ? 'ASI_GECIKTI' : 'ASI_YAKLASIYOR',
      seviye: k.takipDurumu === 'GECIKTI' ? 'UYARI' : 'BILGI',
      asiKaydiId: k.asiKaydiId,
      mesaj: kayitEtiketi(k) + (k.takipDurumu === 'GECIKTI' ? ' Aile sağlığı merkezinize başvurun.' : ''),
    }))
}

// Kayıtları takvim dönemlerine (Doğum, 2. ay sonu, ...) göre gruplar.
export function donemlereGrupla(kayitlar) {
  const gruplar = new Map()
  for (const k of [...kayitlar].sort((a, b) => a.onerilenAy - b.onerilenAy || a.asiAd.localeCompare(b.asiAd, 'tr'))) {
    if (!gruplar.has(k.onerilenAy)) gruplar.set(k.onerilenAy, { ay: k.onerilenAy, donem: donemEtiketi(k.onerilenAy), asilar: [] })
    gruplar.get(k.onerilenAy).asilar.push({ ...k, metin: kayitEtiketi(k) })
  }
  return [...gruplar.values()]
}

export function eriskinOnerileri(yas) {
  return {
    saglikliEriskin: ERISKIN_2026.saglikliEriskin,
    ...(yas >= 65 ? { yas65VeUzeri: ERISKIN_2026.yas65VeUzeri } : {}),
    gebeler: ERISKIN_2026.gebeler,
    riskGrubu: ERISKIN_2026.riskGrubu,
    not: ERISKIN_2026.not,
  }
}

export function islerOlustur({ depo }) {
  async function erisimDenetle(hastaIdHam, kullanici) {
    const hastaId = kimlik(hastaIdHam, 'hastaId')
    const { erisim, hastaVar } = await depo.hastaErisimi(hastaId, kullanici.id)
    if (!hastaVar) throw new ServisHatasi('HASTA_BULUNAMADI', 'Hasta bulunamadı.')
    if (!erisim) throw new ServisHatasi('YETKI_YOK', 'Bu kişinin aşı bilgilerini görme yetkiniz yok.')
    return hastaId
  }

  async function kayitDenetle(hastaId, asiKaydiIdHam) {
    const asiKaydiId = kimlik(asiKaydiIdHam, 'asiKaydiId')
    const sahibi = await depo.asiKaydiHastasi(asiKaydiId)
    if (sahibi !== hastaId) throw new ServisHatasi('ASI_BULUNAMADI', 'Aşı kaydı bulunamadı.')
    return asiKaydiId
  }

  return {
    saglik: () => depo.saglik(),

    // Ulusal takvim (herkese açık, veritabanı gerektirmez).
    takvim() {
      return { ...TAKVIM_2026, tablo: dozListesi(), eriskin: ERISKIN_2026 }
    },

    // Ebeveynin takip ettiği çocuklar (kendisi + yakını olduğu 18 yaş altı kişiler), aşı özetiyle.
    async cocuklarim({ kullanici }) {
      const kisiler = await depo.erisilenKisiler(kullanici.id)
      const cocuklar = kisiler.filter((k) => k.yas < COCUK_YAS_SINIRI)
      const sonuc = []
      for (const c of cocuklar) {
        await depo.takvimHazirla(c.hastaId)
        const kayitlar = await depo.asiKayitlari(c.hastaId)
        sonuc.push({ ...c, ozet: asiOzeti(kayitlar, c.adSoyad), uyarilar: uyarilar(kayitlar) })
      }
      return { cocuklar: sonuc }
    },

    // Çocuğun tam takvimi (dönemlere göre). 18 yaş ve üstünde erişkin aşı önerileri döner.
    async hasta({ kullanici, hastaId }) {
      const id = await erisimDenetle(hastaId, kullanici)
      const h = await depo.hastaBilgisi(id, kullanici.id)
      if (h.yas >= COCUK_YAS_SINIRI) {
        return { tur: 'ERISKIN', hasta: h, oneriler: eriskinOnerileri(h.yas), takvimSurumu: TAKVIM_2026.surum }
      }
      const eklenen = await depo.takvimHazirla(id)
      const kayitlar = await depo.asiKayitlari(id)
      return {
        tur: 'COCUK',
        hasta: h,
        takvimSurumu: TAKVIM_2026.surum,
        yeniPlanlanan: eklenen,
        ozet: asiOzeti(kayitlar, h.adSoyad),
        uyarilar: uyarilar(kayitlar),
        donemler: donemlereGrupla(kayitlar),
      }
    },

    async uygulandi({ kullanici, hastaId, asiKaydiId, govde }) {
      const hId = kimlik(hastaId, 'hastaId')
      const kId = await kayitDenetle(hId, asiKaydiId)
      const g = {
        uygulananTarih: tarih(govde.uygulananTarih, 'uygulananTarih'),
        kurum: metin(govde.kurum, 'kurum', { zorunlu: false, enCok: 120 }),
      }
      await depo.uygulandi({ asiKaydiId: kId, kullaniciId: kullanici.id, ...g })
      return { asiKaydiId: kId, durum: 'UYGULANDI', mesaj: `Aşı ${trTarih(g.uygulananTarih)} tarihinde yapıldı olarak kaydedildi.` }
    },

    async geriAl({ kullanici, hastaId, asiKaydiId }) {
      const hId = kimlik(hastaId, 'hastaId')
      const kId = await kayitDenetle(hId, asiKaydiId)
      const durum = await depo.geriAl({ asiKaydiId: kId, kullaniciId: kullanici.id })
      return { asiKaydiId: kId, durum, mesaj: 'İşaret geri alındı.' }
    },

    async bildirimUret({ kullanici }) {
      if (kullanici.rol !== 'ADMIN') throw new ServisHatasi('YETKI_YOK', 'Bu işlem yalnız ADMIN rolüne açıktır.')
      return depo.bildirimUret()
    },
  }
}
