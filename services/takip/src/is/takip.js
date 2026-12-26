// İş katmanı: girdi denetimi, erişim kontrolü, reçete bazında gruplama ve kullanıcıya yönelik uyarı metinleri.
// Durum hesapları (RaporDurumu, KontrolDurumu, StokDurumu, yeterlilik günü) SQL'dedir (dbo.fn_RaporluIlacTakip);
// burada yalnız bunlardan okunabilir uyarı listesi üretilir.
import { TakipHatasi } from './hatalar.js'
import { yerelZaman } from './zaman.js'

const INT_UST = 2147483647
const TARIH = /^(\d{4})-(\d{2})-(\d{2})$/

export function kimlik(deger, ad) {
  const n = typeof deger === 'string' && /^\d+$/.test(deger) ? Number(deger) : deger
  if (!Number.isSafeInteger(n) || n <= 0 || n > INT_UST) {
    throw new TakipHatasi('GECERSIZ_ISTEK', `${ad} pozitif tam sayı olmalıdır.`)
  }
  return n
}

export function tarih(deger, ad, { zorunlu = true } = {}) {
  if (deger === undefined || deger === null || deger === '') {
    if (zorunlu) throw new TakipHatasi('GECERSIZ_ISTEK', `${ad} zorunludur (YYYY-AA-GG).`)
    return null
  }
  const m = typeof deger === 'string' ? deger.match(TARIH) : null
  const t = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null
  if (!t || t.getUTCFullYear() !== +m[1] || t.getUTCMonth() !== +m[2] - 1 || t.getUTCDate() !== +m[3]) {
    throw new TakipHatasi('GECERSIZ_ISTEK', `${ad} YYYY-AA-GG biçiminde geçerli bir tarih olmalıdır.`)
  }
  return deger
}

// "2026-12-30" -> "30.12.2026"
export const trTarih = (t) => (t ? `${t.slice(8, 10)}.${t.slice(5, 7)}.${t.slice(0, 4)}` : '')

const gunMetni = (n) => (n === 0 ? 'bugün' : `${n} gün kaldı`)

// Reçete için okunabilir uyarılar. seviye: KRITIK | UYARI | BILGI
export function receteUyarilari(r) {
  const u = []
  if (r.raporDurumu === 'RAPOR_BITTI') {
    u.push({ kod: 'RAPOR_BITTI', seviye: 'KRITIK', mesaj: `Rapor ${trTarih(r.raporBitis)} tarihinde bitti. Yenileme için doktorunuzla görüşün.` })
  } else if (r.raporDurumu === 'YENILEME_YAKLASIYOR') {
    u.push({
      kod: 'RAPOR_YENILEME_YAKLASIYOR',
      seviye: 'UYARI',
      mesaj: `Raporun bitmesine ${r.raporKalanGun === 0 ? 'bugün son gün' : `${r.raporKalanGun} gün kaldı`} (bitiş ${trTarih(r.raporBitis)}).`,
    })
  }
  if (r.kontrolDurumu === 'GECTI') {
    u.push({ kod: 'KONTROL_GECTI', seviye: 'UYARI', mesaj: `Kontrol tarihi (${trTarih(r.kontrolTarihi)}) geçti. Kontrole gittiyseniz yeni tarihi girin.` })
  } else if (r.kontrolDurumu === 'YAKLASIYOR') {
    u.push({ kod: 'KONTROL_YAKLASIYOR', seviye: 'BILGI', mesaj: `Kontrol: ${trTarih(r.kontrolTarihi)} (${gunMetni(r.kontrolKalanGun)}).` })
  } else if (r.kontrolDurumu === 'PLANLANMADI' && r.raporDurumu !== 'RAPOR_BITTI') {
    u.push({ kod: 'KONTROL_PLANLANMADI', seviye: 'BILGI', mesaj: 'Kontrol tarihi planlanmamış.' })
  }
  for (const i of r.ilaclar) {
    if (i.stokDurumu === 'BITTI') {
      u.push({ kod: 'STOK_BITTI', seviye: 'KRITIK', ilacId: i.ilacId, mesaj: `${i.ilacAd}: elde ilaç kalmadı.` })
    } else if (i.stokDurumu === 'KRITIK') {
      u.push({ kod: 'STOK_KRITIK', seviye: 'UYARI', ilacId: i.ilacId, mesaj: `${i.ilacAd}: kalan ${i.kalanAdet}, kritik eşikte (${i.kritikStokAdet}).` })
    } else if (i.stokDurumu === 'RAPOR_BITMEDEN_BITECEK') {
      u.push({
        kod: 'RAPOR_BITMEDEN_BITECEK',
        seviye: 'UYARI',
        ilacId: i.ilacId,
        mesaj: `${i.ilacAd} yaklaşık ${i.yeterlilikGun} gün yetecek (tahmini bitiş ${trTarih(i.tahminiBitisTarihi)}); rapor daha uzun geçerli.`,
      })
    }
  }
  const sira = { KRITIK: 0, UYARI: 1, BILGI: 2 }
  return u.sort((a, b) => sira[a.seviye] - sira[b.seviye])
}

// İlaç satırlarını reçete bazında gruplar.
export function receteleriGrupla(satirlar) {
  const receteler = new Map()
  for (const s of satirlar) {
    if (!receteler.has(s.receteId)) {
      receteler.set(s.receteId, {
        receteId: s.receteId,
        receteNo: s.receteNo ?? null,
        doktor: s.doktorId ? { doktorId: s.doktorId, adSoyad: s.doktorAdSoyad, brans: s.brans, kurum: s.kurum ?? null } : null,
        raporBaslangic: s.raporBaslangic,
        raporBitis: s.raporBitis,
        raporKalanGun: s.raporKalanGun,
        raporDurumu: s.raporDurumu,
        kontrolTarihi: s.kontrolTarihi ?? null,
        kontrolKalanGun: s.kontrolKalanGun ?? null,
        kontrolDurumu: s.kontrolDurumu,
        ilaclar: [],
      })
    }
    receteler.get(s.receteId).ilaclar.push({
      receteKalemId: s.receteKalemId,
      ilacId: s.ilacId,
      barkod: s.barkod,
      ilacAd: s.ilacAd,
      form: s.form,
      dozMiktari: s.dozMiktari,
      gunlukDozSayisi: s.gunlukDozSayisi,
      toplamAdet: s.toplamAdet,
      kalanAdet: s.kalanAdet,
      kritikStokAdet: s.kritikStokAdet,
      tedaviBitis: s.tedaviBitis,
      aktifMi: s.aktifMi,
      yeterlilikGun: s.yeterlilikGun,
      tahminiBitisTarihi: s.tahminiBitisTarihi,
      stokDurumu: s.stokDurumu,
    })
  }
  return [...receteler.values()].map((r) => ({ ...r, uyarilar: receteUyarilari(r) }))
}

const ONCELIK_SIRASI = { YUKSEK: 0, ORTA: 1, NORMAL: 2 }
const bosSona = (n) => (n === null || n === undefined ? Number.MAX_SAFE_INTEGER : n)

// Doktor paneli sıralaması: öncelik (kritik stok dahil) -> kritik stoklu ilaç sayısı (çok olan önce)
// -> rapor kalan gün -> kontrol kalan gün (planlanmamış sona) -> ad.
export function doktorSiralama(a, b) {
  return (
    ONCELIK_SIRASI[a.oncelik] - ONCELIK_SIRASI[b.oncelik] ||
    b.kritikStokIlacSayisi - a.kritikStokIlacSayisi ||
    a.raporKalanGun - b.raporKalanGun ||
    bosSona(a.kontrolKalanGun) - bosSona(b.kontrolKalanGun) ||
    String(a.hastaAdSoyad).localeCompare(String(b.hastaAdSoyad), 'tr')
  )
}

// Doktor paneli önceliği (rozet ve sıralama).
export function oncelik(h) {
  if (h.raporKalanGun <= 7 || (h.kontrolKalanGun !== null && h.kontrolKalanGun < 0) || h.kritikStokIlacSayisi > 0) return 'YUKSEK'
  if (h.raporKalanGun <= 15 || (h.kontrolKalanGun !== null && h.kontrolKalanGun <= 7)) return 'ORTA'
  return 'NORMAL'
}

const TUR_KODU = /^[A-Z0-9_]{2,20}$/

function aralik(metin, ad, alt, ust, varsayilan) {
  if (metin === null || metin === undefined || metin === '') return varsayilan
  const n = Number(metin)
  if (!Number.isInteger(n) || n < alt || n > ust) throw new TakipHatasi('GECERSIZ_ISTEK', `${ad} ${alt}-${ust} arasında tam sayı olmalıdır.`)
  return n
}

// Kritik ölçümde kullanıcıya gösterilecek kısa açıklama (bildirim metni SQL'de üretilir).
const trSayi = (n) => String(n).replace('.', ',')

export function vitalMesaji(o) {
  const deger = `${o.ad} ${trSayi(o.deger)} ${o.birim}`
  const aralikMetni = `${trSayi(o.kritikAlt)}-${trSayi(o.kritikUst)}`
  if (o.durum === 'NORMAL') return `${deger} kaydedildi (normal aralık ${aralikMetni}).`
  const yon = o.durum === 'YUKSEK' ? 'üstünde' : 'altında'
  const bildirim = o.bildirimSayisi > 0 ? ` ${o.bildirimSayisi} kişiye bildirim gönderildi.` : ''
  return `${deger} normal aralığın (${aralikMetni}) ${yon}.${bildirim} Şikâyetiniz varsa doktorunuza danışın.`
}

// Ölçüm özetini ve ölçüm listesini türe göre birleştirir (grafik için ölçümler eskiden yeniye).
export function vitalleriGrupla(ozet, olcumler) {
  return ozet.map((z) => ({
    ...z,
    olcumler: olcumler.filter((o) => o.kod === z.kod).map(({ kod: _kod, ...o }) => o),
  }))
}

export function takipIsleriOlustur(depo) {
  async function erisimDenetle(hastaId, kullanici, mesaj) {
    const { erisim, hastaVar } = await depo.hastaErisimi(hastaId, kullanici.id)
    if (!hastaVar) throw new TakipHatasi('HASTA_BULUNAMADI', 'Hasta bulunamadı.')
    if (!erisim) throw new TakipHatasi('YETKI_YOK', mesaj)
  }

  return {
    saglik: () => depo.saglik(),

    async raporluIlaclar({ kullanici, hastaId }) {
      const id = kimlik(hastaId, 'hastaId')
      // Önce varlık: olmayan hasta herkes için 404.
      const { erisim, hastaVar } = await depo.hastaErisimi(id, kullanici.id)
      if (!hastaVar) throw new TakipHatasi('HASTA_BULUNAMADI', 'Hasta bulunamadı.')
      if (!erisim) throw new TakipHatasi('YETKI_YOK', 'Bu hastanın rapor bilgilerini görme yetkiniz yok.')
      const { bugun, satirlar } = await depo.raporluIlaclar(id)
      const raporlar = receteleriGrupla(satirlar)
      const say = (f) => raporlar.filter(f).length
      return {
        hastaId: id,
        bugun,
        ozet: {
          raporSayisi: raporlar.length,
          yenilemeGereken: say((r) => r.raporDurumu !== 'GECERLI'),
          kontrolYaklasanVeyaGecen: say((r) => ['YAKLASIYOR', 'GECTI'].includes(r.kontrolDurumu)),
          stokUyarisi: say((r) => r.uyarilar.some((u) => u.kod.startsWith('STOK_') || u.kod === 'RAPOR_BITMEDEN_BITECEK')),
        },
        raporlar,
      }
    },

    async kontrolGuncelle({ kullanici, receteId, govde }) {
      return depo.kontrolGuncelle({
        receteId: kimlik(receteId, 'receteId'),
        kullaniciId: kullanici.id,
        kontrolTarihi: tarih(govde.kontrolTarihi, 'kontrolTarihi'),
      })
    },

    async raporUzat({ kullanici, receteId, govde }) {
      return depo.raporUzat({
        receteId: kimlik(receteId, 'receteId'),
        kullaniciId: kullanici.id,
        yeniBitis: tarih(govde.yeniBitis, 'yeniBitis'),
        kontrolTarihi: tarih(govde.kontrolTarihi, 'kontrolTarihi', { zorunlu: false }),
      })
    },

    async doktorHastalari({ kullanici }) {
      if (kullanici.rol !== 'DOKTOR') throw new TakipHatasi('YETKI_YOK', 'Doktor paneli yalnız DOKTOR rolüne açıktır.')
      const hastalar = await depo.doktorHastalari(kullanici.id)
      return { hastalar: hastalar.map((h) => ({ ...h, oncelik: oncelik(h) })).sort(doktorSiralama) }
    },

    async bildirimler({ kullanici, sorgu }) {
      const okunmamisMetin = sorgu.get('yalnizOkunmamis')
      if (okunmamisMetin !== null && !['true', 'false', '1', '0'].includes(okunmamisMetin)) {
        throw new TakipHatasi('GECERSIZ_ISTEK', 'yalnizOkunmamis true veya false olmalıdır.')
      }
      const limitMetin = sorgu.get('limit')
      const limit = limitMetin === null ? 50 : Number(limitMetin)
      if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw new TakipHatasi('GECERSIZ_ISTEK', 'limit 1-200 arasında olmalıdır.')
      return depo.bildirimler({ kullaniciId: kullanici.id, yalnizOkunmamis: ['true', '1'].includes(okunmamisMetin), limit })
    },

    async okundu({ kullanici, bildirimId }) {
      const id = bildirimId === undefined ? null : kimlik(bildirimId, 'bildirimId')
      const sonuc = await depo.okunduIsaretle({ kullaniciId: kullanici.id, bildirimId: id })
      if (!sonuc.var) throw new TakipHatasi('BILDIRIM_BULUNAMADI', 'Bildirim bulunamadı.')
      return { guncellenen: sonuc.guncellenen }
    },

    // GET /hasta/{id}/vitaller?tur=KAN_SEKERI&gun=30 - erişim: hasta, yakın, hastanın doktoru, ADMIN
    async vitaller({ kullanici, hastaId, sorgu }) {
      const id = kimlik(hastaId, 'hastaId')
      const gun = aralik(sorgu.get('gun'), 'gun', 1, 365, 30)
      const turHam = sorgu.get('tur')
      const tur = turHam === null || turHam === '' ? null : turHam.toUpperCase()
      if (tur !== null && !TUR_KODU.test(tur)) throw new TakipHatasi('GECERSIZ_ISTEK', 'tur geçersiz (ör. KAN_SEKERI).')
      await erisimDenetle(id, kullanici, 'Bu hastanın ölçümlerini görme yetkiniz yok.')
      const { turGecerli, ozet, olcumler } = await depo.vitaller({ hastaId: id, gun, tur })
      if (!turGecerli) throw new TakipHatasi('GECERSIZ_ISTEK', `Tanımsız ölçüm türü: ${tur}.`)
      return { hastaId: id, gun, turler: vitalleriGrupla(ozet, olcumler) }
    },

    // POST /hasta/{id}/vitaller - yetki ve kurallar dbo.sp_VitalOlcumKaydet'te (hasta, yakın, ADMIN)
    async vitalKaydet({ kullanici, hastaId, govde }) {
      const id = kimlik(hastaId, 'hastaId')
      if (typeof govde.tur !== 'string' || !TUR_KODU.test(govde.tur.toUpperCase())) {
        throw new TakipHatasi('GECERSIZ_ISTEK', 'tur zorunludur (ör. NABIZ, KAN_SEKERI, SISTOLIK).')
      }
      const deger = typeof govde.deger === 'string' && govde.deger.trim() !== '' ? Number(govde.deger.replace(',', '.')) : govde.deger
      if (typeof deger !== 'number' || !Number.isFinite(deger)) throw new TakipHatasi('GECERSIZ_ISTEK', 'deger sayı olmalıdır.')
      if (Math.round(deger * 100) / 100 !== deger) throw new TakipHatasi('GECERSIZ_ISTEK', 'deger en fazla 2 ondalık basamak içerebilir.')
      const kaynak = govde.kaynak === undefined || govde.kaynak === null ? 'MANUEL' : String(govde.kaynak).toUpperCase()
      if (!['MANUEL', 'CIHAZ'].includes(kaynak)) throw new TakipHatasi('GECERSIZ_ISTEK', 'kaynak MANUEL veya CIHAZ olmalıdır.')
      if (govde.notlar !== undefined && govde.notlar !== null && (typeof govde.notlar !== 'string' || govde.notlar.length > 200)) {
        throw new TakipHatasi('GECERSIZ_ISTEK', 'notlar en fazla 200 karakterlik metin olmalıdır.')
      }
      const olcum = await depo.vitalKaydet({
        hastaId: id,
        kullaniciId: kullanici.id,
        tur: govde.tur.toUpperCase(),
        deger,
        zaman: yerelZaman(govde.olcumZamani, 'olcumZamani'),
        kaynak,
        notlar: govde.notlar ?? null,
      })
      return { ...olcum, kritikMi: olcum.durum !== 'NORMAL', mesaj: vitalMesaji(olcum) }
    },

    // GET /raporlar/kpi?ay=12 - kimliksiz toplu göstergeler (veri ambarı); ADMIN ve DOKTOR
    async kpi({ kullanici, sorgu }) {
      if (!['ADMIN', 'DOKTOR'].includes(kullanici.rol)) throw new TakipHatasi('YETKI_YOK', 'KPI raporu yalnız ADMIN ve DOKTOR rolüne açıktır.')
      const aySayisi = aralik(sorgu.get('ay'), 'ay', 1, 36, 12)
      return { donem: 'son 30 gün', ...(await depo.kpi({ aySayisi })) }
    },

    // POST /raporlar/kpi/yenile - veri ambarını son N gün için yeniden yükler; ADMIN
    async kpiYenile({ kullanici, govde }) {
      if (kullanici.rol !== 'ADMIN') throw new TakipHatasi('YETKI_YOK', 'Bu işlem yalnız ADMIN rolüne açıktır.')
      const gun = aralik(govde.gun, 'gun', 1, 365, 35)
      return depo.kpiYenile({ gun })
    },

    // GET /raporlar/olap - SSAS çok boyutlu küp; ADMIN ve DOKTOR
    async olap({ kullanici }) {
      if (!['ADMIN', 'DOKTOR'].includes(kullanici.rol)) throw new TakipHatasi('YETKI_YOK', 'OLAP küpü yalnız ADMIN ve DOKTOR rolüne açıktır.')
      return depo.olap()
    },

    async bildirimUret({ kullanici }) {
      if (kullanici.rol !== 'ADMIN') throw new TakipHatasi('YETKI_YOK', 'Bu işlem yalnız ADMIN rolüne açıktır.')
      return depo.bildirimUret()
    },
  }
}
