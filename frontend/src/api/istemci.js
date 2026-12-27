// Gateway istemcisi. Web'de Vite proxy'si (/api -> gateway) kullanılır.
// Telefonda çalışırken VITE_API_ADRES ile gateway'in ağdaki adresi verilir
// (örn. http://192.168.1.20:8090).
import { ref } from 'vue'

const TABAN = import.meta.env.VITE_API_ADRES ?? ''
const TOKEN = 'eilac_token'
const KULLANICI = 'eilac_kullanici'
export const oturumKullanici = ref(JSON.parse(localStorage.getItem(KULLANICI) ?? 'null'))

async function hataGovdesi(yanit) {
  try {
    return await yanit.json()
  } catch {
    return null
  }
}

function oturumuDusur() {
  cikisYap()
  if (!location.hash.startsWith('#/profil')) location.hash = '#/profil'
}

async function istek(yontem, yol, govde) {
  const token = localStorage.getItem(TOKEN)
  const yanit = await fetch(`${TABAN}${yol}`, {
    method: yontem,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(govde !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: govde !== undefined ? JSON.stringify(govde) : undefined,
  })
  if (!yanit.ok) {
    const govdeHata = await hataGovdesi(yanit)
    const hata = new Error(govdeHata?.mesaj || govdeHata?.message || `${yol} isteği başarısız: ${yanit.status}`)
    hata.durum = yanit.status
    hata.kod = govdeHata?.kod
    hata.mesaj = govdeHata?.mesaj || govdeHata?.message
    const acikAuth = ['/api/auth/giris', '/api/auth/kayit', '/api/auth/sifre-unuttum', '/api/auth/sifre-sifirla']
    if (yanit.status === 401 && !acikAuth.includes(yol) && token) oturumuDusur()
    throw hata
  }
  if (yanit.status === 204) return null
  const metin = await yanit.text()
  return metin ? JSON.parse(metin) : null
}

export const apiGet = (yol) => istek('GET', yol)
export const apiPost = (yol, govde) => istek('POST', yol, govde)
export const apiPut = (yol, govde) => istek('PUT', yol, govde)
export const apiPatch = (yol, govde) => istek('PATCH', yol, govde)
export const apiDelete = (yol) => istek('DELETE', yol)

export function apiTaban() {
  return TABAN
}

export function bugunYerel() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// ---------- Oturum ----------
function oturumuYaz(c) {
  localStorage.setItem(TOKEN, c.token)
  const kullanici = { kullaniciId: c.kullaniciId, ad: c.ad, rol: c.rol }
  localStorage.setItem(KULLANICI, JSON.stringify(kullanici))
  oturumKullanici.value = kullanici
  hastalarOnbellek = null
  return c
}
export async function girisYap(eposta, sifre) {
  return oturumuYaz(await apiPost('/api/auth/giris', { eposta, sifre }))
}
export async function kayitOl(govde) {
  return oturumuYaz(await apiPost('/api/auth/kayit', govde))
}
export const kullaniciEkle = (govde) => apiPost('/api/auth/kullanicilar', govde)
export const sifreUnuttum = (eposta) => apiPost('/api/auth/sifre-unuttum', { eposta })
export const sifreSifirla = (govde) => apiPost('/api/auth/sifre-sifirla', govde)
export function oturumToken() {
  return localStorage.getItem(TOKEN) || ''
}
export function cikisYap() {
  localStorage.removeItem(TOKEN)
  localStorage.removeItem(KULLANICI)
  localStorage.removeItem('eilac_hasta')
  oturumKullanici.value = null
  hastalarOnbellek = null
  try { window.EIlacNative?.oturumSil?.() } catch { /* web */ }
}
export const oturumVar = () => !!localStorage.getItem(TOKEN)
export const aktifKullanici = () => oturumKullanici.value
export const kpiGorebilir = () => ['ADMIN', 'DOKTOR'].includes(aktifKullanici()?.rol)
export const vitalYazabilir = () => ['ADMIN', 'HASTA', 'YAKIN'].includes(aktifKullanici()?.rol)
export const eczaciMi = () => aktifKullanici()?.rol === 'ECZACI'
export const doktorMu = () => aktifKullanici()?.rol === 'DOKTOR'

// Seçili hasta (randevu vb. listeler bu hastaya göre gelir). Boşsa tüm erişilebilir hastalar.
export const seciliHastaId = () => localStorage.getItem('eilac_hasta') || ''
export function hastaSec(id) {
  if (id) localStorage.setItem('eilac_hasta', id)
  else localStorage.removeItem('eilac_hasta')
  hastalarOnbellek = null
}

// Listeler için hasta: seçili hasta, yoksa /api/auth/hastalar'daki ilk hasta (kendisi önce gelir)
let hastalarOnbellek = null
export async function erisilenHastalar() {
  if (!hastalarOnbellek) {
    const y = await apiGet('/api/auth/hastalar')
    hastalarOnbellek = (y?.hastalar ?? []).map((h) => ({
      id: String(h.hastaId),
      ad: h.adSoyad,
      yas: h.yas,
      iliski: h.iliski,
    }))
  }
  return hastalarOnbellek
}
export async function hastaIdBul() {
  if (seciliHastaId()) return seciliHastaId()
  const liste = await erisilenHastalar()
  return liste[0]?.id ?? ''
}
export async function hastaYoluGerekli() {
  const id = await hastaIdBul()
  if (!id) throw Object.assign(new Error('Hasta yok'), { mesaj: 'Takip edilen hasta yok' })
  return id
}
