// Gateway istemcisi.
//  - Web: Vite proxy'si (/api -> gateway) kullanılır, adres boş kalır.
//  - Android emülatörü: bilgisayarın localhost'u 10.0.2.2'dir.
//  - Gerçek telefon: frontend/.env.local içine VITE_API_ADRES=http://192.168.x.x:8080
import { Capacitor } from '@capacitor/core'

const TABAN = import.meta.env.VITE_API_ADRES
  ?? (Capacitor.isNativePlatform() ? 'http://10.0.2.2:8080' : '')
const TOKEN = 'eilac_token'
const KULLANICI = 'eilac_kullanici'

async function istek(yontem, yol, govde) {
  const token = localStorage.getItem(TOKEN)
  const yanit = await fetch(`${TABAN}${yol}`, {
    method: yontem,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(govde ? { 'Content-Type': 'application/json' } : {}),
    },
    body: govde ? JSON.stringify(govde) : undefined,
  })
  if (!yanit.ok) {
    const hata = new Error(`${yol} isteği başarısız: ${yanit.status}`)
    hata.durum = yanit.status
    throw hata
  }
  return yanit.status === 204 ? null : yanit.json()
}

export const apiGet = (yol) => istek('GET', yol)
export const apiPost = (yol, govde) => istek('POST', yol, govde)
export const apiPut = (yol, govde) => istek('PUT', yol, govde)

// ---------- Oturum ----------
export async function girisYap(eposta, sifre) {
  const c = await apiPost('/api/auth/giris', { eposta, sifre })
  localStorage.setItem(TOKEN, c.token)
  localStorage.setItem(KULLANICI, JSON.stringify({ kullaniciId: c.kullaniciId, ad: c.ad, rol: c.rol }))
  return c
}
export function cikisYap() {
  localStorage.removeItem(TOKEN)
  localStorage.removeItem(KULLANICI)
  localStorage.removeItem('eilac_hasta')
  hastalarOnbellek = null
}
export const oturumVar = () => !!localStorage.getItem(TOKEN)
export const aktifKullanici = () => JSON.parse(localStorage.getItem(KULLANICI) ?? 'null')

// Seçili hasta (randevu vb. listeler bu hastaya göre gelir). Boşsa tüm erişilebilir hastalar.
export const seciliHastaId = () => localStorage.getItem('eilac_hasta') || ''
export const hastaSec = (id) => (id ? localStorage.setItem('eilac_hasta', id) : localStorage.removeItem('eilac_hasta'))

// Listeler için hasta: seçili hasta, yoksa /api/auth/hastalar'daki ilk hasta (kendisi önce gelir)
let hastalarOnbellek = null
export async function erisilenHastalar() {
  if (!hastalarOnbellek) {
    const y = await apiGet('/api/auth/hastalar')
    hastalarOnbellek = (y?.hastalar ?? []).map((h) => ({ id: String(h.hastaId), ad: h.adSoyad, yas: h.yas, iliski: h.iliski }))
  }
  return hastalarOnbellek
}
export async function hastaIdBul() {
  if (seciliHastaId()) return seciliHastaId()
  const liste = await erisilenHastalar()
  return liste[0]?.id ?? ''
}
