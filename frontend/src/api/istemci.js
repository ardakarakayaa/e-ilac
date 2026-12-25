// Gateway istemcisi. Web'de Vite proxy'si (/api -> gateway) kullanılır.
// Telefonda çalışırken VITE_API_ADRES ile gateway'in ağdaki adresi verilir
// (örn. http://192.168.1.20:8080).
import { ref } from 'vue'

const TABAN = import.meta.env.VITE_API_ADRES ?? ''
const TOKEN = 'eilac_token'
const KULLANICI = 'eilac_kullanici'

async function hataGovdesi(yanit) {
  try {
    return await yanit.json()
  } catch {
    return null
  }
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

// ---------- Oturum ----------
export async function girisYap(eposta, sifre) {
  const c = await apiPost('/api/auth/giris', { eposta, sifre })
  localStorage.setItem(TOKEN, c.token)
  localStorage.setItem(KULLANICI, JSON.stringify({ kullaniciId: c.kullaniciId, ad: c.ad, rol: c.rol }))
  hastalarOnbellek = null
  oturumSurumu.value += 1
  return c
}
export function cikisYap() {
  localStorage.removeItem(TOKEN)
  localStorage.removeItem(KULLANICI)
  localStorage.removeItem('eilac_hasta')
  hastalarOnbellek = null
  oturumSurumu.value += 1
}
// Alt menü gibi bileşenlerin giriş/çıkışta kendini yenilemesi için (rol değişince menü değişir)
export const oturumSurumu = ref(0)
export const oturumVar = () => !!localStorage.getItem(TOKEN)
export const aktifKullanici = () => JSON.parse(localStorage.getItem(KULLANICI) ?? 'null')
export const kpiGorebilir = () => ['ADMIN', 'DOKTOR'].includes(aktifKullanici()?.rol)
export const eczaciMi = () => aktifKullanici()?.rol === 'ECZACI'
export const vitalYazabilir = () => ['ADMIN', 'HASTA', 'YAKIN'].includes(aktifKullanici()?.rol)

// Seçili hasta (randevu vb. listeler bu hastaya göre gelir). Boşsa tüm erişilebilir hastalar.
export const seciliHastaId = () => localStorage.getItem('eilac_hasta') || ''
export const hastaSec = (id) => (id ? localStorage.setItem('eilac_hasta', id) : localStorage.removeItem('eilac_hasta'))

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
