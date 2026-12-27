// İş katmanı: girdi denetimi, erişim kontrolü ve yakının ekranda göreceği okunabilir durum metinleri.
// Yetki kuralları SQL'dedir (dbo.fn_YakinYonetimYetkisi, dbo.fn_IlacEklemeYetkisi, dbo.fn_OnayYetkisiVarMi,
// dbo.fn_YakinYetkiMatrisi - database/16_yakin_asi_ilac_tanima.sql). Burada SQL'e gitmeden önce girdi denetlenir.
import { ServisHatasi } from './hatalar.js'
import { kimlik, mantiksal, metin, sayi, secenek, tarih, trTarih } from './dogrula.js'

export const AYAR = {
  servisAdi: 'YakinServisi',
  logAdi: 'yakin',
  sahip: 'Atanmadi',
  govdeSiniri: () => 16 * 1024,
}

export const ILISKILER = ['ES', 'EBEVEYN', 'COCUK', 'KARDES', 'BAKICI', 'DIGER']
export const ONAY_MODLARI = ['HASTA', 'YAKIN', 'ORTAK', 'KRITIKTE_YAKIN']
const SAAT = /^([01]\d|2[0-3]):([0-5]\d)$/
const BARKOD = /^\d{8,14}$/

export const ONAY_MODU_ACIKLAMA = {
  HASTA: 'Dozu yalnız hastanın kendisi "içtim" olarak işaretler; yakınlar görür.',
  YAKIN: 'Dozu yalnız onay yetkili yakın "içti" olarak işaretler (çocuk, bakıma muhtaç yaşlı).',
  ORTAK: 'Hasta veya onay yetkili yakın işaretleyebilir.',
  KRITIKTE_YAKIN: 'Hasta işaretler; doz 30 dakikadan fazla gecikirse onay yetkili yakın da işaretleyebilir.',
}

// Doz durumunu yakının anlayacağı dile çevirir.
export function dozEtiketi(d) {
  switch (d.durum) {
    case 'ALINDI':
      return { kod: 'ICTI', metin: 'İçti' }
    case 'GEC_ALINDI':
      return { kod: 'GEC_ICTI', metin: `Geç içti (${d.kaydirmaDakika > 0 ? `${d.kaydirmaDakika} dk kaydırıldı` : 'tolerans sonrası'})` }
    case 'KACIRILDI':
      return { kod: 'ICMEDI', metin: 'İçmedi (kaçırıldı)' }
    case 'ATLANDI':
      return { kod: 'ATLANDI', metin: 'Atlandı' }
    case 'IPTAL':
      return { kod: 'IPTAL', metin: 'İptal' }
    default:
      return d.gecikmeDakika > 0
        ? { kod: 'GECIKTI', metin: `${d.gecikmeDakika} dk gecikti, henüz içilmedi` }
        : { kod: 'BEKLIYOR', metin: 'Saati gelmedi' }
  }
}

export function gunOzeti(dozlar) {
  const say = (f) => dozlar.filter(f).length
  const o = {
    toplam: dozlar.filter((d) => d.durum !== 'IPTAL').length,
    icti: say((d) => d.durum === 'ALINDI' || d.durum === 'GEC_ALINDI'),
    gecIcti: say((d) => d.durum === 'GEC_ALINDI'),
    icmedi: say((d) => d.durum === 'KACIRILDI'),
    geciken: say((d) => d.durum === 'BEKLIYOR' && d.gecikmeDakika > 0),
    bekleyen: say((d) => d.durum === 'BEKLIYOR' && !(d.gecikmeDakika > 0)),
  }
  o.metin =
    o.toplam === 0
      ? 'Bugün planlı doz yok.'
      : [
          `Bugün ${o.toplam} dozdan ${o.icti} tanesi içildi`,
          o.geciken ? `${o.geciken} doz gecikti` : null,
          o.icmedi ? `${o.icmedi} doz kaçırıldı` : null,
          o.bekleyen ? `${o.bekleyen} doz bekliyor` : null,
        ]
          .filter(Boolean)
          .join(', ') + '.'
  return o
}

// Yakına gösterilecek uyarılar (en önemlisi önce).
export function durumUyarilari(dozlar) {
  const u = []
  for (const d of dozlar) {
    if (d.durum === 'KACIRILDI') {
      u.push({ kod: 'DOZ_KACIRILDI', seviye: 'KRITIK', dozId: d.dozId, mesaj: `${d.ilacAd} (${d.planlananZaman.slice(11, 16)}) içilmedi.` })
    } else if (d.durum === 'BEKLIYOR' && d.gecikmeDakika >= 30) {
      u.push({
        kod: 'DOZ_GECIKTI',
        seviye: 'UYARI',
        dozId: d.dozId,
        mesaj: `${d.ilacAd} (${d.planlananZaman.slice(11, 16)}) ${d.gecikmeDakika} dakikadır bekliyor.${d.onaylayabilirMi ? ' İçtiyse işaretleyebilirsiniz.' : ''}`,
      })
    }
  }
  return u.sort((a, b) => (a.seviye === b.seviye ? 0 : a.seviye === 'KRITIK' ? -1 : 1))
}

export function epostaMaskele(e) {
  if (!e || !e.includes('@')) return e
  const [ad, alan] = e.split('@')
  return `${ad.slice(0, 1)}***@${alan}`
}

function yakinGirdisi(govde, { guncelleme = false } = {}) {
  const g = {
    iliski: secenek(govde.iliski, 'iliski', ILISKILER, { zorunlu: !guncelleme }),
    onayYetkisi: mantiksal(govde.onayYetkisi, 'onayYetkisi', guncelleme ? {} : { varsayilan: false }),
    ilacEklemeYetkisi: mantiksal(govde.ilacEklemeYetkisi, 'ilacEklemeYetkisi', guncelleme ? {} : { varsayilan: false }),
    yakinYonetimYetkisi: mantiksal(govde.yakinYonetimYetkisi, 'yakinYonetimYetkisi', guncelleme ? {} : { varsayilan: false }),
    bildirimAlir: mantiksal(govde.bildirimAlir, 'bildirimAlir', guncelleme ? {} : { varsayilan: true }),
  }
  if (guncelleme && Object.values(g).every((v) => v === null)) {
    throw new ServisHatasi('GECERSIZ_ISTEK', 'Güncellenecek en az bir alan verilmelidir.')
  }
  return g
}

export function ilacGirdisi(govde, bugun) {
  if ((govde.ilacId === undefined || govde.ilacId === null) && !govde.barkod) {
    throw new ServisHatasi('GECERSIZ_ISTEK', 'ilacId veya barkod verilmelidir (barkodu kameradan okutabilirsiniz).')
  }
  const barkod = govde.barkod === undefined || govde.barkod === null ? null : String(govde.barkod)
  if (barkod !== null && !BARKOD.test(barkod)) throw new ServisHatasi('GECERSIZ_ISTEK', 'barkod 8-14 haneli olmalıdır.')
  const gunlukDozSayisi = sayi(govde.gunlukDozSayisi, 'gunlukDozSayisi', { alt: 1, ust: 8, tam: true })
  if (!Array.isArray(govde.saatler) || govde.saatler.some((s) => typeof s !== 'string' || !SAAT.test(s))) {
    throw new ServisHatasi('GECERSIZ_ISTEK', 'saatler "SS:DD" biçiminde metin dizisi olmalıdır (ör. ["09:00","21:00"]).')
  }
  if (govde.saatler.length !== gunlukDozSayisi || new Set(govde.saatler).size !== gunlukDozSayisi) {
    throw new ServisHatasi('GECERSIZ_ISTEK', 'saatler birbirinden farklı ve gunlukDozSayisi kadar olmalıdır.')
  }
  const baslangicTarihi = tarih(govde.baslangicTarihi ?? bugun, 'baslangicTarihi')
  const bitisTarihi = tarih(govde.bitisTarihi, 'bitisTarihi')
  if (bitisTarihi < baslangicTarihi) throw new ServisHatasi('GECERSIZ_ISTEK', 'bitisTarihi baslangicTarihi tarihinden önce olamaz.')
  return {
    ilacId: govde.ilacId === undefined || govde.ilacId === null ? null : kimlik(govde.ilacId, 'ilacId'),
    barkod,
    dozMiktari: sayi(govde.dozMiktari ?? 1, 'dozMiktari', { alt: 0.01, ust: 20 }),
    gunlukDozSayisi,
    saatler: [...govde.saatler].sort(),
    baslangicTarihi,
    bitisTarihi,
    toplamAdet: sayi(govde.toplamAdet, 'toplamAdet', { alt: 1, ust: 10000, tam: true }),
    kritikStokAdet: sayi(govde.kritikStokAdet ?? 5, 'kritikStokAdet', { alt: 0, ust: 1000, tam: true }),
    minDozAraligiDk: sayi(govde.minDozAraligiDk, 'minDozAraligiDk', { alt: 30, ust: 1440, tam: true, zorunlu: false }),
    notlar: metin(govde.notlar, 'notlar', { zorunlu: false, enCok: 500 }),
  }
}

export function islerOlustur({ depo }) {
  async function erisimDenetle(hastaIdHam, kullanici) {
    const hastaId = kimlik(hastaIdHam, 'hastaId')
    const { erisim, hastaVar } = await depo.hastaErisimi(hastaId, kullanici.id)
    if (!hastaVar) throw new ServisHatasi('HASTA_BULUNAMADI', 'Hasta bulunamadı.')
    if (!erisim) throw new ServisHatasi('YETKI_YOK', 'Bu hastanın bilgilerini görme yetkiniz yok.')
    return hastaId
  }

  return {
    saglik: () => depo.saglik(),

    // Kullanıcının kendisi ve yakını olduğu hastalar, bugünkü "içti mi" özetiyle.
    async hastalarim({ kullanici }) {
      const satirlar = await depo.hastalarim(kullanici.id)
      return {
        hastalar: satirlar.map(({ bugunDozlari, ...h }) => ({ ...h, bugun: gunOzeti(bugunDozlari) })),
      }
    },

    // "İlacını içti mi?": bugünün dozları (kim işaretledi, ben onaylayabilir miyim) + son N gün.
    async durum({ kullanici, hastaId, sorgu }) {
      const id = await erisimDenetle(hastaId, kullanici)
      const gunMetni = sorgu.get('gun')
      const gun = gunMetni === null ? 7 : sayi(gunMetni, 'gun', { alt: 1, ust: 30, tam: true })
      const d = await depo.durum(id, kullanici.id, gun)
      const dozlar = d.dozlar.map((x) => ({ ...x, etiket: dozEtiketi(x) }))
      return {
        hasta: d.hasta,
        bugun: d.bugun,
        ozet: gunOzeti(dozlar),
        uyarilar: durumUyarilari(dozlar),
        dozlar,
        gecmis: d.gunluk,
        uyumYuzdesi30Gun: d.uyum30,
        not: 'Doz işaretleme: POST /api/doz/{dozId}/alindi (onay moduna göre yetki dbo.fn_OnayYetkisiVarMi ile denetlenir).',
      }
    },

    // Yakınlar ve yetki matrisi.
    async yakinlar({ kullanici, hastaId }) {
      const id = await erisimDenetle(hastaId, kullanici)
      const [m, yetki] = await Promise.all([depo.yakinMatrisi(id), depo.yetkilerim(id, kullanici.id)])
      const satirlar = m.satirlar.map((s) => ({
        ...s,
        eposta: yetki.yakinYonetir || s.kullaniciId === kullanici.id ? s.eposta : epostaMaskele(s.eposta),
        benMiyim: s.kullaniciId === kullanici.id,
      }))
      return {
        hastaId: id,
        hastaAdSoyad: m.hastaAdSoyad,
        hesabiVarMi: m.hesabiVarMi,
        onayModu: m.onayModu,
        onayModuAciklama: ONAY_MODU_ACIKLAMA[m.onayModu],
        benimYetkilerim: yetki,
        matris: satirlar,
        kolonlar: {
          dozOnay: 'İlacı "içti" olarak işaretleyebilir (EVET / HAYIR / GECIKMEDE)',
          gorur: 'İlaç ve doz durumunu görür',
          ilacEkler: 'Hastaya ilaç ekleyebilir',
          yakinYonetir: 'Yakın ekler/çıkarır, yetki ve onay modunu değiştirir',
          bildirimAlir: 'Hatırlatma, gecikme ve kaçırılan doz bildirimi alır',
        },
      }
    },

    async yakinEkle({ kullanici, hastaId, govde }) {
      const id = kimlik(hastaId, 'hastaId')
      const eposta = metin(govde.eposta, 'eposta', { enCok: 120 }).toLowerCase()
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(eposta)) throw new ServisHatasi('GECERSIZ_ISTEK', 'eposta geçerli bir adres olmalıdır.')
      const g = yakinGirdisi(govde)
      const sonuc = await depo.yakinEkle({ hastaId: id, islemYapanId: kullanici.id, eposta, ...g })
      return { hastaYakinId: sonuc.hastaYakinId, mesaj: 'Yakın eklendi; kendisine bildirim gönderildi.' }
    },

    async yakinGuncelle({ kullanici, hastaId, yakinKullaniciId, govde }) {
      const g = yakinGirdisi(govde, { guncelleme: true })
      await depo.yakinGuncelle({
        hastaId: kimlik(hastaId, 'hastaId'),
        islemYapanId: kullanici.id,
        yakinKullaniciId: kimlik(yakinKullaniciId, 'yakinKullaniciId'),
        ...g,
      })
      return { mesaj: 'Yakın yetkileri güncellendi.' }
    },

    async yakinKaldir({ kullanici, hastaId, yakinKullaniciId }) {
      const yid = kimlik(yakinKullaniciId, 'yakinKullaniciId')
      await depo.yakinKaldir({ hastaId: kimlik(hastaId, 'hastaId'), islemYapanId: kullanici.id, yakinKullaniciId: yid })
      return { mesaj: yid === kullanici.id ? 'Yakın listesinden ayrıldınız.' : 'Yakın listeden çıkarıldı.' }
    },

    async onayModu({ kullanici, hastaId, govde }) {
      const onayModu = secenek(govde.onayModu, 'onayModu', ONAY_MODLARI)
      await depo.onayModuGuncelle({ hastaId: kimlik(hastaId, 'hastaId'), islemYapanId: kullanici.id, onayModu })
      return { onayModu, aciklama: ONAY_MODU_ACIKLAMA[onayModu] }
    },

    // Hastanın etkin ilaçları (doktor reçetesi ve hasta/yakın eklemeleri; kim eklediği ile).
    async ilaclar({ kullanici, hastaId }) {
      const id = await erisimDenetle(hastaId, kullanici)
      return { hastaId: id, ilaclar: await depo.ilaclar(id) }
    },

    // Hasta veya ilaç ekleme yetkili yakın ilaç ekler; doz planı hemen üretilir.
    async ilacEkle({ kullanici, hastaId, govde }) {
      const id = kimlik(hastaId, 'hastaId')
      const bugun = await depo.bugun()
      const g = ilacGirdisi(govde, bugun)
      let ilacId = g.ilacId
      if (ilacId === null) {
        const ilac = await depo.barkodlaIlac(g.barkod)
        if (!ilac) throw new ServisHatasi('ILAC_BULUNAMADI', `${g.barkod} barkodlu ilaç katalogda yok.`)
        ilacId = ilac.ilacId
      }
      const s = await depo.ilacEkle({ hastaId: id, islemYapanId: kullanici.id, ...g, ilacId })
      return {
        ...s,
        mesaj: `İlaç eklendi: ${trTarih(g.baslangicTarihi)} - ${trTarih(g.bitisTarihi)}, günde ${g.gunlukDozSayisi} kez (${g.saatler.join(', ')}). ${s.eklenenDoz} doz planlandı.`,
      }
    },

    async ilacKaldir({ kullanici, hastaId, receteKalemId }) {
      const id = kimlik(hastaId, 'hastaId')
      const kalem = kimlik(receteKalemId, 'receteKalemId')
      const s = await depo.ilacKaldir({ hastaId: id, islemYapanId: kullanici.id, receteKalemId: kalem })
      return { ...s, mesaj: `${s.ilacAd} listeden kaldırıldı.` }
    },
  }
}
