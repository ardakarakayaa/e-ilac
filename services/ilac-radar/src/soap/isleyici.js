// SOAP adaptoru: XML istegi -> is katmani (radar.js) -> XML yaniti. Is mantigi burada yoktur.
import { RadarHatasi, hataCevir } from '../is/hatalar.js'
import { kullaniciIdOku } from '../rest/yonlendirici.js'
import { AD_ALANI, alan, el, fault, islemAdi, zarf } from './xml.js'

// Bos/eksik -> undefined; sayi olmayan metin NaN kalir ve is katmaninda reddedilir.
function sayi(metin) {
  return metin === undefined || metin === '' ? undefined : Number(metin)
}

function eczaneXml(e) {
  return (
    '<eczane>' +
    el('eczaneKodu', e.eczaneKodu) +
    el('ad', e.ad) +
    el('il', e.il) +
    el('ilce', e.ilce) +
    el('nobetciMi', e.nobetciMi) +
    el('guvenSkoru', e.guvenSkoru) +
    el('mesafeKm', e.mesafeKm) +
    el('adet', e.adet) +
    '</eczane>'
  )
}

const eczaneListesiXml = (liste) => `<eczaneler>${liste.map(eczaneXml).join('')}</eczaneler>`
const ilacXml = (i) => `<ilac>${el('barkod', i.barkod)}${el('ad', i.ad)}${el('etkenMadde', i.etkenMadde)}</ilac>`

const ISLEMLER = {
  async StokSorgula(radar, xml) {
    const sonuc = await radar.stokSorgula({
      barkod: alan(xml, 'barkod'),
      il: alan(xml, 'il'),
      ilce: alan(xml, 'ilce'),
      enlem: sayi(alan(xml, 'enlem')),
      boylam: sayi(alan(xml, 'boylam')),
    })
    return `<StokSorgulaResponse xmlns="${AD_ALANI}">${ilacXml(sonuc.ilac)}${eczaneListesiXml(sonuc.eczaneler)}</StokSorgulaResponse>`
  },

  async Ayirt(radar, xml, kullaniciId) {
    const s = await radar.ayirt({
      barkod: alan(xml, 'barkod'),
      eczaneKodu: alan(xml, 'eczaneKodu'),
      adet: sayi(alan(xml, 'adet')),
      hastaId: sayi(alan(xml, 'hastaId')),
      kullaniciId,
    })
    return (
      `<AyirtResponse xmlns="${AD_ALANI}">` +
      el('ayirtmaKodu', s.ayirtmaKodu) +
      el('durum', s.durum) +
      el('eczaneKodu', s.eczaneKodu) +
      el('barkod', s.barkod) +
      el('adet', s.adet) +
      el('baslangicZamani', s.baslangicZamani) +
      el('bitisZamani', s.bitisZamani) +
      el('sureDakika', s.sureDakika) +
      '</AyirtResponse>'
    )
  },

  async MuadilOner(radar, xml) {
    const sonuc = await radar.muadilOner({
      barkod: alan(xml, 'barkod'),
      il: alan(xml, 'il'),
      enlem: sayi(alan(xml, 'enlem')),
      boylam: sayi(alan(xml, 'boylam')),
    })
    const muadiller = sonuc.muadiller
      .map(
        (m) =>
          '<muadil>' +
          el('barkod', m.barkod) +
          el('ad', m.ad) +
          el('form', m.form) +
          el('doz', m.doz) +
          el('uretici', m.uretici) +
          eczaneListesiXml(m.eczaneler) +
          '</muadil>',
      )
      .join('')
    return `<MuadilOnerResponse xmlns="${AD_ALANI}">${ilacXml(sonuc.ilac)}<muadiller>${muadiller}</muadiller></MuadilOnerResponse>`
  },

  async AyirtmaDurum(radar, xml, kullaniciId) {
    const s = await radar.ayirtmaDurum({ ayirtmaKodu: alan(xml, 'ayirtmaKodu'), hastaId: sayi(alan(xml, 'hastaId')), kullaniciId })
    return (
      `<AyirtmaDurumResponse xmlns="${AD_ALANI}">` +
      el('ayirtmaKodu', s.ayirtmaKodu) +
      el('durum', s.durum) +
      el('eczaneKodu', s.eczaneKodu) +
      el('barkod', s.barkod) +
      el('adet', s.adet) +
      el('baslangicZamani', s.baslangicZamani) +
      el('bitisZamani', s.bitisZamani) +
      el('kalanDakika', s.kalanDakika) +
      '</AyirtmaDurumResponse>'
    )
  },

  async AyirtmaIptal(radar, xml, kullaniciId) {
    const s = await radar.ayirtmaIptal({ ayirtmaKodu: alan(xml, 'ayirtmaKodu'), hastaId: sayi(alan(xml, 'hastaId')), kullaniciId })
    return `<AyirtmaIptalResponse xmlns="${AD_ALANI}">${el('ayirtmaKodu', s.ayirtmaKodu)}${el('durum', s.durum)}</AyirtmaIptalResponse>`
  },
}

// Donus: async (govde, log) => { durum, xml }. SOAP 1.1 geregi soap:Fault HTTP 500 ile doner.
export function soapOlustur(radar) {
  return async function soapIsle(govde, log = () => {}, basliklar = {}) {
    const kullaniciId = kullaniciIdOku(basliklar)
    try {
      const ad = islemAdi(govde)
      if (!Object.hasOwn(ISLEMLER, ad ?? '')) {
        throw new RadarHatasi('GECERSIZ_ISTEK', `Bilinmeyen veya eksik SOAP islemi: ${ad ?? '(yok)'}.`)
      }
      return { durum: 200, xml: zarf(await ISLEMLER[ad](radar, govde, kullaniciId)) }
    } catch (e) {
      const hata = hataCevir(e)
      if (hata !== e) log('error', e)
      return { durum: 500, xml: fault(hata.faultKodu, hata.kod, hata.message) }
    }
  }
}
