import { bildirimler } from '../api/takip'
import { bugunkuDozlar } from '../api/doz'
import { oturumVar } from '../api/istemci'
import { mobilCihazMi, nativeKopru } from './mobil'

const GORULEN = 'eilac_gorulen_bildirim'
let zamanlayici = null

function gorulenOku() {
  try { return new Set(JSON.parse(localStorage.getItem(GORULEN) || '[]')) } catch { return new Set() }
}
function gorulenYaz(kume) {
  localStorage.setItem(GORULEN, JSON.stringify([...kume].slice(-80)))
}

async function kopruyuBekle() {
  if (nativeKopru() || !mobilCihazMi()) return nativeKopru()
  for (let i = 0; i < 10; i++) {
    await new Promise((r) => setTimeout(r, 150))
    if (nativeKopru()) return nativeKopru()
  }
  return nativeKopru()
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

export function telefonBildir(baslik, mesaj, etiket) {
  if (!mesaj) return
  const kopru = nativeKopru()
  if (kopru?.bildirimGoster) {
    try {
      kopru.bildirimGoster(String(baslik || 'e-İlaç'), String(mesaj), String(etiket || Date.now()))
      return
    } catch { /* web bildirimine düş */ }
  }
  if ('Notification' in window && Notification.permission === 'granted') {
    try { new Notification(baslik || 'e-İlaç', { body: mesaj, tag: etiket }) } catch { /* WebView kısıtı */ }
  }
}

async function kutuTara() {
  if (!oturumVar()) return
  try {
    const kutu = await bildirimler(true)
    const gorulen = gorulenOku()
    for (const b of kutu.bildirimler ?? []) {
      const id = String(b.bildirimId)
      if (gorulen.has(id)) continue
      gorulen.add(id)
      telefonBildir('e-İlaç', b.mesaj, `bildirim-${id}`)
    }
    gorulenYaz(gorulen)
  } catch { /* servis kapalıysa sessiz */ }
}

async function dozTara() {
  if (!oturumVar()) return
  try {
    const d = await bugunkuDozlar()
    const simdi = Date.now()
    const gorulen = gorulenOku()
    for (const doz of d.liste ?? []) {
      if (doz.durum !== 'BEKLIYOR') continue
      const t = Date.parse(doz.planlananZaman)
      if (Number.isNaN(t) || t > simdi + 60000 || t < simdi - 30 * 60000) continue
      const id = `doz-${doz.dozId}`
      if (gorulen.has(id)) continue
      gorulen.add(id)
      telefonBildir('İlaç zamanı', `${doz.ilacAd} · ${doz.dozMetni || ''}`.trim(), id)
    }
    gorulenYaz(gorulen)
  } catch { /* hasta seçilmediyse doz yok */ }
}

export async function telefonBildirimleriniBaslat() {
  await bildirimIzniIste()
  await kutuTara()
  await dozTara()
  clearInterval(zamanlayici)
  zamanlayici = setInterval(() => {
    kutuTara()
    dozTara()
  }, 60000)
}

export function telefonBildirimleriniDurdur() {
  clearInterval(zamanlayici)
  zamanlayici = null
}
