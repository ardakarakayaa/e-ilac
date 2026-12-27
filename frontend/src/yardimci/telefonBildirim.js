import { dozAlindi, hastaBugunkuDozlar } from '../api/doz'
import { yakinHastalarim, yakinlar } from '../api/yakin'
import { bildir } from './anlik'
import { dozKimligi, dozlariIsle, ilacSaatiMesaji, kutuYenile, kutuyuBosalt, tamMesaj } from './bildirimKutusu'
import { oturumVar } from '../api/istemci'
import { kopruyuBekle, nativeKopru } from './mobil'
import { dozHatirlat, dozHatirlatKapat } from './dozHatirlatma'
import { nativeDozlariYaz, nativeOturumYaz, nativeWidgetYaz } from './nativeHatirlatma'
import { oturumToken } from '../api/istemci'

const GORULEN = 'eilac_gorulen_bildirim'
let zamanlayici = null

function gorulenOku() {
  try { return new Set(JSON.parse(localStorage.getItem(GORULEN) || '[]')) } catch { return new Set() }
}
function gorulenYaz(kume) {
  localStorage.setItem(GORULEN, JSON.stringify([...kume].slice(-80)))
}

export async function bildirimIzniIste() {
  const kopru = await kopruyuBekle()
  if (kopru) {
    try { kopru.bildirimIzniIste?.() } catch { /* izin penceresi yok */ }
    try {
      if (kopru.bildirimIzniVar && !kopru.bildirimIzniVar()) return 'denied'
    } catch { /* eski kabuk */ }
    return 'native'
  }
  if (!('Notification' in window)) return 'yok'
  if (Notification.permission === 'granted') return 'granted'
  if (Notification.permission === 'denied') return 'denied'
  try { return await Notification.requestPermission() } catch { return 'denied' }
}

export function telefonBildir(baslik, mesaj, etiket, doz) {
  if (!mesaj) return
  const kopru = nativeKopru()
  if (kopru?.bildirimGoster) {
    try {
      kopru.bildirimGoster(String(baslik || 'e-İlaç'), String(mesaj), String(etiket || Date.now()))
      return
    } catch { /* web bildirimine düş */ }
  }
  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      const n = new Notification(baslik || 'e-İlaç', { body: mesaj, tag: etiket })
      n.onclick = () => {
        window.focus()
        if (doz?.dozId) {
          dozHatirlat(doz)
          location.hash = `#/?aldim=${encodeURIComponent(doz.dozId)}`
        }
      }
    } catch { /* WebView kısıtı */ }
  }
}

async function kutuTara() {
  if (!oturumVar()) return
  try {
    const kutu = await kutuYenile()
    const gorulen = gorulenOku()
    for (const b of kutu.bildirimler ?? []) {
      if (b.okunduMu) continue
      const id = String(b.bildirimId)
      if (gorulen.has(id)) continue
      gorulen.add(id)
      telefonBildir('e-İlaç', tamMesaj(b), `bildirim-${id}`)
    }
    gorulenYaz(gorulen)
  } catch { /* servis kapalıysa sessiz */ }
}

// Doz saati: kendi dozların + "bildirim alır" ayarı açık olduğun yakınlarının dozları.
// Tam saatinde haber vermek için bir dakikadan yakın dozlara ayrıca zamanlayıcı kurulur.
let yakinDozSaati = null
let kisiBellek = null // yakın listesi 5 dakikada bir yenilenir (sunucunun istek sınırı var)
async function takipEdilenler() {
  if (kisiBellek && Date.now() - kisiBellek.zaman < 5 * 60000) return kisiBellek.liste
  const { hastalar = [] } = await yakinHastalarim()
  const liste = await Promise.all(hastalar.map(async (h) => {
    if (h.taraf === 'HASTA') return { id: h.hastaId, ad: '' }
    if (h.taraf !== 'YAKIN') return null
    const y = await yakinlar(h.hastaId).catch(() => null)
    return y?.matris?.some((k) => k.benMiyim && k.bildirimAlir) ? { id: h.hastaId, ad: h.adSoyad } : null
  }))
  kisiBellek = { zaman: Date.now(), liste: liste.filter(Boolean) }
  return kisiBellek.liste
}

export async function dozTara() {
  if (!oturumVar()) return
  try {
    const kisiler = await takipEdilenler()
    const listeler = await Promise.all(kisiler.map((k) =>
      hastaBugunkuDozlar(k.id).then((l) => l.map((d) => ({ ...d, kisi: k.ad }))).catch(() => [])))
    const tumDozlar = listeler.flat()
    nativeOturumYaz(oturumToken(), kisiler.map((k) => ({ id: String(k.id), ad: k.ad || '' })))
    const nativeAlarm = nativeDozlariYaz(tumDozlar)
    const bekleyen = tumDozlar.filter((d) => d.durum === 'BEKLIYOR').sort((a, b) => String(a.planlananZaman).localeCompare(String(b.planlananZaman)))
    const siradaki = bekleyen[0]
    nativeWidgetYaz(siradaki
      ? { baslik: 'e-İlaç', satir: `${siradaki.kisi ? `${siradaki.kisi} · ` : ''}${siradaki.ilacAd}`, alt: `${String(siradaki.planlananZaman).slice(11, 16)} · ${bekleyen.length} bekleyen doz` }
      : { baslik: 'e-İlaç', satir: 'Bekleyen doz yok', alt: 'Uygulamayı aç' })
    const simdi = Date.now()
    const gorulen = gorulenOku()
    let enYakin = Infinity
    const yeniler = new Set()
    for (const doz of listeler.flat()) {
      if (doz.durum !== 'BEKLIYOR') continue
      const t = Date.parse(doz.planlananZaman)
      if (Number.isNaN(t) || t < simdi - 30 * 60000) continue
      if (t > simdi) { enYakin = Math.min(enYakin, t - simdi); continue }
      const id = dozKimligi(doz)
      if (gorulen.has(id)) continue
      gorulen.add(id)
      yeniler.add(id)
      const mesaj = ilacSaatiMesaji(doz.kisi, doz.ilacAd, doz.planlananZaman.slice(11, 16))
      if (!nativeAlarm) telefonBildir('İlaç zamanı', mesaj, id, doz)
      dozHatirlat(doz)
      bildir(mesaj, 'bilgi', { eylemYazi: 'Aldım', eylem: async () => {
        try {
          const c = await dozAlindi(doz.dozId)
          bildir(c.mesaj || 'Doz alındı.')
          dozHatirlatKapat()
        } catch (e) { bildir(e.mesaj || 'Doz işaretlenemedi.', 'hata') }
      } })
    }
    gorulenYaz(gorulen)
    if (oturumVar()) dozlariIsle(listeler.flat(), yeniler)
    clearTimeout(yakinDozSaati)
    if (enYakin <= 60000 && oturumVar()) yakinDozSaati = setTimeout(dozTara, enYakin + 200)
  } catch { /* servis kapalıysa sessiz */ }
}

export async function telefonBildirimleriniBaslat() {
  kisiBellek = null
  await bildirimIzniIste()
  // Önce dozlar: kutudaki mesajlara kişi adı ve saat eklenebilsin.
  await dozTara()
  await kutuTara()
  clearInterval(zamanlayici)
  zamanlayici = setInterval(() => {
    kutuTara()
    dozTara()
  }, 60000)
}

export function telefonBildirimleriniDurdur() {
  clearInterval(zamanlayici)
  clearTimeout(yakinDozSaati)
  kisiBellek = null
  kutuyuBosalt()
  zamanlayici = null
}

