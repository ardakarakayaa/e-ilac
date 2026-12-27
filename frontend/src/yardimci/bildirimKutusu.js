// Zil menüsünün verisi: sunucudaki bildirim kutusu + bu cihazda verilen "ilaç saati geldi" bildirimleri.
import { computed, ref } from 'vue'
import { bildirimler, bildirimleriOkundu, bildirimOkundu } from '../api/takip'
import { aktifKullanici, oturumVar } from '../api/istemci'

const EN_COK = 60
const sunucu = ref([])
export const sunucuOkunmamis = ref(0)
const yerel = ref([]) // [{ id, dozId, zaman, okundu }]
const dozBilgi = ref({}) // dozId -> { kisi, ilac, zaman, doz, durum }: sunucu mesajında kişi ve saat her zaman yok
export const panelAcik = ref(false)

let sahip = null
const anahtar = () => `eilac_ilac_bildirim_${aktifKullanici()?.kullaniciId ?? ''}`
function hazirla() {
  if (sahip === anahtar()) return
  sahip = anahtar()
  sunucu.value = []
  sunucuOkunmamis.value = 0
  try {
    const k = JSON.parse(localStorage.getItem(sahip) || '{}')
    yerel.value = k.liste ?? []
    dozBilgi.value = k.dozlar ?? {}
  } catch { yerel.value = []; dozBilgi.value = {} }
}
function sakla() {
  yerel.value = [...yerel.value].sort((a, b) => b.zaman.localeCompare(a.zaman)).slice(0, EN_COK)
  const son = Object.entries(dozBilgi.value).sort((a, b) => b[1].zaman.localeCompare(a[1].zaman)).slice(0, EN_COK * 4)
  dozBilgi.value = Object.fromEntries(son)
  try { localStorage.setItem(sahip, JSON.stringify({ liste: yerel.value, dozlar: dozBilgi.value })) } catch { /* depolama kapalı */ }
}
export function kutuyuBosalt() {
  sahip = null
  sunucu.value = []
  sunucuOkunmamis.value = 0
  yerel.value = []
  dozBilgi.value = {}
  panelAcik.value = false
}

export function kutuyaYaz(kutu) {
  hazirla()
  sunucu.value = kutu.bildirimler ?? []
  sunucuOkunmamis.value = kutu.okunmamisSayisi ?? 0
}
export async function kutuYenile() {
  const kutu = await bildirimler()
  if (oturumVar()) kutuyaYaz(kutu)
  return kutu
}

// dozlar: takip edilen kişilerin bugünkü dozları; yeniler: şu an haberi verilen kayıt kimlikleri
export function dozlariIsle(dozlar, yeniler) {
  hazirla()
  const simdi = Date.now()
  const var_ = new Set(yerel.value.map((y) => y.id))
  const bilgi = { ...dozBilgi.value }
  const eklenen = []
  for (const d of dozlar) {
    bilgi[d.dozId] = { kisi: d.kisi, ilac: d.ilacAd, zaman: d.planlananZaman, durum: d.durum,
      doz: [d.dozMiktari && `${String(d.dozMiktari).replace('.', ',')} adet`, { AC: 'aç karnına', TOK: 'tok karnına' }[d.aclikTokluk]].filter(Boolean).join(' · ') }
    const id = dozKimligi(d)
    if (Date.parse(d.planlananZaman) > simdi || var_.has(id)) continue
    eklenen.push({ id, dozId: String(d.dozId), zaman: d.planlananZaman, okundu: !yeniler.has(id) })
  }
  dozBilgi.value = bilgi
  yerel.value = [...yerel.value, ...eklenen]
  sakla()
}
export const dozKimligi = (d) => `doz-${d.dozId}-${d.planlananZaman.slice(0, 16)}`
export const ilacSaatiMesaji = (kisi, ilac, saat) =>
  (kisi ? `${kisi} için ilaç içme saati geldi: ${ilac} (${saat})` : `İlacını içme saati geldi: ${ilac} (${saat})`)
// Sunucu mesajında eksikse kişi adı ve doz saati eklenir ("Delix dozu kaçırıldı." -> "Ayşe Yılmaz: … (09:00)").
export function tamMesaj(b) {
  const d = b.dozId && dozBilgi.value[b.dozId]
  if (!d) return b.mesaj
  const saat = d.zaman.slice(11, 16)
  return `${d.kisi && !b.mesaj.includes(d.kisi) ? `${d.kisi}: ` : ''}${b.mesaj}${/\d\d:\d\d/.test(b.mesaj) ? '' : ` (${saat})`}`
}

const BASLIK = {
  DOZ: ['İlaç hatırlatması', 'hap'], KACIRILDI: ['İlaç kaçırıldı', 'hap'], GECIKME: ['İlaç gecikti', 'hap'], RAPOR: ['Rapor ve kontrol', 'doktor'],
  VITAL: ['Ölçüm uyarısı', 'damla'], ASI: ['Aşı', 'asi'], STOK: ['İlaç azalıyor', 'hap'], SISTEM: ['Bilgi', 'zil'],
}
export const liste = computed(() => [
  ...sunucu.value.map((b) => {
    const [baslik, ikon] = BASLIK[b.tur] ?? BASLIK.SISTEM
    return { id: `s-${b.bildirimId}`, sunucuId: b.bildirimId, tur: b.tur, baslik, ikon, mesaj: tamMesaj(b), zaman: b.olusturmaZamani,
      okundu: b.okunduMu, dozId: b.dozId ? String(b.dozId) : '', doz: b.dozId ? dozBilgi.value[b.dozId] : null }
  }),
  ...yerel.value.filter((y) => dozBilgi.value[y.dozId]).map((y) => {
    const d = dozBilgi.value[y.dozId]
    return { id: y.id, tur: 'SAAT', baslik: d.kisi ? 'Yakınının ilaç saati' : 'İlaç saati geldi', ikon: 'saat',
      mesaj: ilacSaatiMesaji(d.kisi, d.ilac, y.zaman.slice(11, 16)), zaman: y.zaman, okundu: y.okundu, dozId: y.dozId, doz: d }
  }),
].sort((a, b) => b.zaman.localeCompare(a.zaman)))
export const okunmamisSayisi = computed(() => sunucuOkunmamis.value + yerel.value.filter((y) => !y.okundu).length)

export async function okunduYap(b) {
  if (b.okundu) return
  if (b.sunucuId) {
    await bildirimOkundu(b.sunucuId)
    sunucu.value = sunucu.value.map((x) => (x.bildirimId === b.sunucuId ? { ...x, okunduMu: true } : x))
    sunucuOkunmamis.value = Math.max(0, sunucuOkunmamis.value - 1)
  } else {
    yerel.value = yerel.value.map((y) => (y.id === b.id ? { ...y, okundu: true } : y))
    sakla()
  }
}
export async function hepsiOkundu() {
  yerel.value = yerel.value.map((y) => ({ ...y, okundu: true }))
  sakla()
  if (!sunucuOkunmamis.value) return
  await bildirimleriOkundu()
  sunucu.value = sunucu.value.map((x) => ({ ...x, okunduMu: true }))
  sunucuOkunmamis.value = 0
}
