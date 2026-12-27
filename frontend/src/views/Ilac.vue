<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import SifreAlani from '../components/SifreAlani.vue'
import Kart from '../components/Kart.vue'
import DerinKutu from '../components/DerinKutu.vue'
import Ikon from '../components/Ikon.vue'
import Buton from '../components/Buton.vue'
import BosDurum from '../components/BosDurum.vue'
import Rozet from '../components/Rozet.vue'
import SekmeGrubu from '../components/SekmeGrubu.vue'
import EczaneHaritasi from '../components/EczaneHaritasi.vue'
import TalepHaritasi from '../components/TalepHaritasi.vue'
import KameraTarayici from '../components/KameraTarayici.vue'
import KilitKatman from '../components/KilitKatman.vue'
import MetinAlani from '../components/MetinAlani.vue'
import { erisilenHastalar, hastaSec, kullaniciEkle, oturumKullanici, oturumVar, seciliHastaId } from '../api/istemci'
import { bildir } from '../yardimci/anlik'
import IlIlce from '../components/IlIlce.vue'
import { ildenKonum, konumIste, konumIzniVarMi } from '../yardimci/konum'
import { sesDevam, sesDuraklat as konusmayiDuraklat, sesKes as konusmayiKes, sesliOku as konusmayiBaslat } from '../yardimci/ses'
import { barkodOku, belgeYukle, ilacAra, ilacOzeti } from '../api/tanima'
import { hastaIlaclari } from '../api/yakin'
import { prospektusSohbet } from '../api/prospektus'
import {
  ayirtmaIptal, eczaneAyirtmalari, eczaneStokGuncelle, eczaneStokOku, ayirtmaOnayla, ayirtmaReddet, ayirtmaTeslim,
  haberVerIptal, haberVerKaydet, haberVerListe, hastaAyirtmalari, ilacAyirt, muadilOner, stokSorgula, talepHaritasi,
  eczaneleriGetir, eczaneEkle,
} from '../api/radar'

const barkod = ref('')
const ad = ref('')
const il = ref('')
const ilce = ref('')
const konumDurum = ref('')
const ilElleGerekli = ref(false)
const talepIl = ref('')
const talepIlce = ref('')
const hata = ref('')
const sonuc = ref(null)
const ozet = ref(null)
const ozetHata = ref('')
const arama = ref([])
const stok = ref(null)
const ilGeneliOneri = ref(null)
const muadil = ref(null)
const not = ref('')
const konum = ref(null)
const ayirtmalar = ref([])
const eczaneKuyruk = ref([])
const eczaneStok = ref(null)
const eczaneStokAdet = ref('')
const harita = ref(null)
const haberler = ref([])
const kameraAcik = ref(false)
const sesDurumu = ref('') // '' | 'okuyor' | 'duraklatildi'
const sohbetSoru = ref('')
const sohbetCevap = ref('')
const sohbetHata = ref('')
const sohbetYukleniyor = ref(false)
const receteKalemleri = ref([])
const secilenKalem = ref({})
const gorunum = ref('liste') // liste | harita
const iptalOnay = ref('')
const muadilVurgu = ref(false)
const stokVurgu = ref(false)
const eczaneler = ref([])
const secilenEczane = ref('')
const yeniEczane = ref({ ad: '', il: '', ilce: '', telefon: '' })
const adminStokBarkod = ref('')
const adminStokAdet = ref('')
const yeniKullanici = ref({
  rol: 'DOKTOR', ad: '', soyad: '', eposta: '', sifre: '', telefon: '',
  brans: '', kurum: '', diplomaNo: '', eczaneKodu: '',
})
const kullaniciNot = ref('')
const belgeAd = ref('')
const belgeArama = ref([])
const belgeIlac = ref(null)
const belgeTuru = ref('KT')
const belgeMetin = ref('')
const belgeUrl = ref('')
const belgeTarih = ref('')
const belgeNot = ref('')
const simdi = ref(Date.now())
let saat = null
const AKTIF_AYIRTMA = ['BEKLIYOR', 'ONAYLANDI']

const AC_TOK = { AC: 'Aç karnına', TOK: 'Tok karnına', FARKETMEZ: 'Aç veya tok fark etmez', BELIRTILMEMIS: 'Aç veya tok bilgisi kaynakta yok' }

const girisVar = computed(() => !!oturumKullanici.value || oturumVar())
const eczaci = computed(() => oturumKullanici.value?.rol === 'ECZACI')
const admin = computed(() => oturumKullanici.value?.rol === 'ADMIN')
const doktor = computed(() => oturumKullanici.value?.rol === 'DOKTOR')
const hastaKayitlari = computed(() => girisVar.value && !eczaci.value)
const hastalarYukleniyor = ref(false)
const ayirtEdebilir = computed(() => !eczaci.value && (!doktor.value || !!seciliHasta.value))
const talepGorebilir = computed(() => admin.value || eczaci.value)
const hastalar = ref([])
const seciliHasta = ref(seciliHastaId())
const seciliHastaKaydi = computed(() => hastalar.value.find((h) => h.id === seciliHasta.value))
const ayirtmaBaslik = computed(() => (seciliHastaKaydi.value?.iliski === 'KENDISI' || oturumKullanici.value?.rol === 'HASTA' ? 'Ayırtmalarım' : 'Seçili hastanın ayırtmaları'))
const ilacSekme = ref('tanima')
const ilacSekmeler = computed(() => {
  if (admin.value) {
    return [
      { deger: 'yonetim', etiket: 'Yönetim' },
      { deger: 'tanima', etiket: 'Tanıma' },
      { deger: 'talepler', etiket: 'Talepler' },
    ]
  }
  if (eczaci.value) {
    return [
      { deger: 'kuyruk', etiket: 'Kuyruk' },
      { deger: 'tanima', etiket: 'Tanıma' },
      { deger: 'talepler', etiket: 'Talepler' },
    ]
  }
  return [
    { deger: 'tanima', etiket: 'Tanıma' },
    { deger: 'kayitlar', etiket: 'Kayıtlar' },
  ]
})
const gosterilenAyirtmalar = computed(() => ayirtmalar.value.slice(0, 15))
const muadilHepsi = ref(false)
const siraliMuadiller = computed(() => {
  const liste = [...(muadil.value?.muadiller || [])]
  return liste.sort((a, b) => (b.eczaneler?.length || 0) - (a.eczaneler?.length || 0))
})
const gosterilenMuadiller = computed(() => (muadilHepsi.value ? siraliMuadiller.value : siraliMuadiller.value.slice(0, 8)))

function varsayilanSekme() {
  if (admin.value) return 'yonetim'
  if (eczaci.value) return 'kuyruk'
  return 'tanima'
}

function radarHata(e, yedek) {
  if (e.durum === 401) return 'Oturum bulunamadı, tekrar giriş yap.'
  if (e.durum === 403) {
    return eczaci.value
      ? 'Bu işlem için yetkin yok: ayırtma, çalıştığın eczaneye ait değil veya hesabın eczacı olarak bu eczaneye bağlı değil.'
      : 'Bu işlem için yetkin yok.'
  }
  if (e.durum === 404) return 'Ayırtma bulunamadı.'
  if (e.durum === 409) return 'Ayırtmanın durumu bu işleme uygun değil (süresi dolmuş veya başka bir işlem yapılmış olabilir).'
  if (e.durum === 503) return 'Servise şu an ulaşılamıyor, biraz sonra tekrar dene.'
  return e.mesaj || yedek
}

function kalanDk(a) {
  if (!AKTIF_AYIRTMA.includes(a.durum)) return 0
  const bitis = Date.parse(a.bitisZamani)
  return Number.isNaN(bitis) ? a.kalanDakika : Math.max(0, Math.ceil((bitis - simdi.value) / 60000))
}

function ilYazmayaYonlendir() {
  ilElleGerekli.value = true
  nextTick(() => {
    const alan = document.querySelector('input[data-stok-il]')
    alan?.focus()
    alan?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  })
}

async function konumAl({ sessiz = false } = {}) {
  konumDurum.value = 'Konum isteniyor…'
  const p = await konumIste()
  if (p.hata) {
    konum.value = null
    konumDurum.value = `${p.hata} İli yazarak devam edebilirsin.`
    ilElleGerekli.value = true
    if (!sessiz) {
      bildir(`${p.hata} Eczane araması için ili yaz.`, 'hata')
      ilYazmayaYonlendir()
    }
    return false
  }
  konum.value = { enlem: p.enlem, boylam: p.boylam }
  ilElleGerekli.value = false
  try {
    const yer = await ildenKonum(p.enlem, p.boylam)
    if (yer.il) il.value = yer.il
    if (yer.ilce) ilce.value = yer.ilce
    konumDurum.value = yer.il ? `Konum alındı: ${[yer.il, yer.ilce].filter(Boolean).join(' / ')}` : 'Konum alındı.'
  } catch {
    konumDurum.value = 'Konum alındı; ili listeden kontrol et.'
  }
  return true
}

async function stokIcinHazirla() {
  if (!il.value.trim()) await konumAl()
  if (!il.value.trim()) {
    hata.value = 'Eczane araması için konum izni ver veya il yaz.'
    bildir(hata.value, 'hata')
    ilYazmayaYonlendir()
    return false
  }
  return true
}

function sohbetSifirla() {
  sohbetSoru.value = ''
  sohbetCevap.value = ''
  sohbetHata.value = ''
}

async function ozetYukle(ilacId) {
  ozet.value = null
  ozetHata.value = ''
  sohbetSifirla()
  try {
    ozet.value = await ilacOzeti(ilacId)
  } catch (e) {
    ozetHata.value = e.kod === 'PROSPEKTUS_YOK'
      ? 'Bu ilaç için kullanma talimatı bulunamadı. Özet resmi KT metni veya OpenFDA etiketinden üretilir; kaynak yoksa metin uydurulmaz.'
      : (e.mesaj || 'Özet alınamadı.')
  }
}

async function sohbetSor() {
  const soru = sohbetSoru.value.trim()
  if (!soru) return
  sohbetHata.value = ''
  sohbetCevap.value = ''
  sohbetYukleniyor.value = true
  try {
    const kod = barkod.value.trim()
    const ayniIlac = sonuc.value?.ilac?.barkod && sonuc.value.ilac.barkod === kod
    const c = await prospektusSohbet({
      ...(ayniIlac && sonuc.value.ilac.ilacId ? { ilacId: sonuc.value.ilac.ilacId } : {}),
      barkod: kod || sonuc.value?.ilac?.barkod,
      soru,
    })
    sohbetCevap.value = c.cevap || ''
  } catch (e) {
    sohbetHata.value = e.mesaj || 'Soru yanıtlanamadı.'
  } finally {
    sohbetYukleniyor.value = false
  }
}

function katalogBarkod(ham) {
  const s = String(ham || '').replace(/\s/g, '')
  if (/^\d{14}$/.test(s) && s.startsWith('0')) return s.slice(1)
  if (/^\d{12}$/.test(s)) return `0${s}`
  return s
}

function ilaciYerlestir(ilac) {
  if (!ilac) return
  if (ilac.barkod) barkod.value = ilac.barkod
  if (ilac.ad) ad.value = ilac.ad
  arama.value = []
}

function bolgeMetni() {
  return [il.value.trim(), ilce.value.trim()].filter(Boolean).join(' / ')
}

function stokluMu(liste) {
  return (liste || []).some((e) => Number(e.adet) > 0)
}

function stokluEczaneMetni(liste) {
  const n = (liste || []).filter((e) => Number(e.adet) > 0).length
  const yer = bolgeMetni() || 'Seçilen il'
  if (!n) return `${yer} içinde stoklu eczane yok`
  if (n === 1) return `${yer} içinde 1 eczanede stok var`
  return `${yer} içinde ${n} eczanede stok var`
}

function stokOzetMetni() {
  const liste = stok.value?.eczaneler || []
  const yer = bolgeMetni() || 'Seçilen il'
  if (!liste.length) return `${yer} içinde eczane listesi alınamadı.`
  const n = liste.filter((e) => Number(e.adet) > 0).length
  if (!n) return `${yer} içinde ${liste.length} eczane tarandı; kullanılabilir stok yok.`
  return `${yer} içinde ${liste.length} eczaneden ${n} tanesinde stok var.`
}

async function kartaKaydir(id, vurgu) {
  let hedef = null
  for (let i = 0; i < 10 && !hedef; i++) {
    await nextTick()
    hedef = document.getElementById(id)
    if (!hedef) await new Promise((r) => requestAnimationFrame(r))
  }
  if (!hedef) return
  hedef.scrollIntoView({ behavior: 'smooth', block: 'start' })
  vurgu.value = false
  await nextTick()
  vurgu.value = true
  window.setTimeout(() => { vurgu.value = false }, 1700)
}

async function stokaKaydir() {
  await kartaKaydir('stok-sonuc', stokVurgu)
}

async function stokVeMuadilGetir() {
  if (!barkod.value.trim()) return
  if (!(await stokIcinHazirla())) return
  await stokBak(barkod.value)
  if (!stok.value) return
  await stokaKaydir()
  if (!stokluMu(stok.value.eczaneler)) await muadilleriYukle()
}

async function tani() {
  hata.value = ''
  not.value = ''
  ozet.value = null
  ozetHata.value = ''
  stok.value = null
  muadil.value = null
  if (!girisVar.value) { hata.value = 'Giriş yapman gerekiyor.'; return }
  const kod = barkod.value.trim()
  if (!kod) {
    if (ad.value.trim().length >= 2) return ara()
    hata.value = 'Barkod veya ilaç adı gir.'
    return
  }
  try {
    const oncekiAd = ad.value.trim()
    sonuc.value = await barkodOku(kod)
    if (sonuc.value?.uyarilar) {
      sonuc.value = { ...sonuc.value, uyarilar: sonuc.value.uyarilar.filter((u) => u.kod !== 'KONTROL_HANESI') }
    }
    ilaciYerlestir(sonuc.value.ilac)
    if (oncekiAd && sonuc.value.ilac?.ad && oncekiAd.toLocaleLowerCase('tr') !== sonuc.value.ilac.ad.toLocaleLowerCase('tr')) {
      bildir('Barkod kullanıldı; ilaç adı katalogdaki ada göre güncellendi.')
    }
    if (sonuc.value.ilac?.ilacId) await ozetYukle(sonuc.value.ilac.ilacId)
    await stokVeMuadilGetir()
  } catch (e) {
    sonuc.value = null
    hata.value = e.durum === 401 ? 'Giriş yapman gerekiyor.' : (e.mesaj || 'İlaç bulunamadı.')
  }
}

async function kameraSonuc(r) {
  kameraAcik.value = false
  if (r.ilac?.barkod) {
    sonuc.value = r?.uyarilar ? { ...r, uyarilar: r.uyarilar.filter((u) => u.kod !== 'KONTROL_HANESI') } : r
    ilaciYerlestir(r.ilac)
    if (r.ilac.ilacId) await ozetYukle(r.ilac.ilacId)
    await stokVeMuadilGetir()
    return
  }
  if (r.adaylar?.length) {
    arama.value = r.adaylar
    bildir(r.mesaj || 'Aday ilaçlar bulundu.')
    return
  }
  hata.value = r.mesaj || 'İlaç bulunamadı.'
}

async function ara() {
  hata.value = ''
  if (!girisVar.value) { hata.value = 'Giriş yapman gerekiyor.'; return }
  if (ad.value.trim().length < 2) {
    hata.value = 'Aramak için en az 2 karakter yaz.'
    return
  }
  barkod.value = ''
  try {
    const y = await ilacAra(ad.value.trim())
    arama.value = y.ilaclar ?? y.sonuclar ?? (Array.isArray(y) ? y : [])
    if (!arama.value.length) hata.value = 'Bu ada uyan ilaç bulunamadı.'
  } catch (e) {
    hata.value = e.mesaj || 'Arama yapılamadı.'
  }
}

const oneriYok = ref(false)
function adYazildi() {
  oneriYok.value = false
  arama.value = []
  if (ad.value.trim()) barkod.value = ''
}

function kalemlerIcin(hedefBarkod) {
  return receteKalemleri.value.filter((k) => k.barkod === hedefBarkod)
}

function kalemIdIcin(hedefBarkod) {
  const liste = kalemlerIcin(hedefBarkod)
  if (liste.length === 1) return liste[0].receteKalemId
  if (liste.length > 1) return Number(secilenKalem.value[hedefBarkod] || liste[0].receteKalemId)
  return undefined
}

async function kalemleriYukle() {
  if (!girisVar.value || eczaci.value) {
    receteKalemleri.value = []
    return
  }
  try {
    const y = await hastaIlaclari()
    receteKalemleri.value = y.ilaclar ?? []
  } catch {
    receteKalemleri.value = []
  }
}

async function ilGeneliOnerisiYukle() {
  ilGeneliOneri.value = null
  const ilAd = il.value.trim()
  const ilceAd = ilce.value.trim()
  if (!ilAd || !ilceAd || !stok.value || stokluMu(stok.value.eczaneler)) return
  try {
    const ilStok = await stokSorgula(katalogBarkod(barkod.value), ilAd, '', konum.value)
    const n = (ilStok.eczaneler || []).filter((e) => Number(e.adet) > 0).length
    ilGeneliOneri.value = { il: ilAd, ilce: ilceAd, n }
  } catch {
    ilGeneliOneri.value = { il: ilAd, ilce: ilceAd, n: null }
  }
}

async function ilGenelindeBak() {
  ilce.value = ''
  ilGeneliOneri.value = null
  await stokVeMuadilGetir()
}

async function stokBak(hedefBarkod = barkod.value) {
  hata.value = ''
  ilGeneliOneri.value = null
  try {
    const kod = katalogBarkod(hedefBarkod)
    stok.value = await stokSorgula(kod, il.value.trim(), ilce.value.trim(), konum.value)
    barkod.value = stok.value?.ilac?.barkod || kod
    await kalemleriYukle()
    await ilGeneliOnerisiYukle()
  } catch (e) {
    stok.value = null
    ilGeneliOneri.value = null
    hata.value = e.mesaj || 'Stok sorgulanamadı.'
  }
}

async function stokSor(hedefBarkod = barkod.value) {
  if (!(await stokIcinHazirla())) return
  muadil.value = null
  await stokBak(hedefBarkod)
  if (!stok.value) return
  await stokaKaydir()
}

async function muadileKaydir() {
  await kartaKaydir('muadiller', muadilVurgu)
}

async function muadilStokSor(m) {
  barkod.value = m.barkod
  if (m.ad) ad.value = m.ad
  await tani()
}

async function muadilleriYukle() {
  if (!(await stokIcinHazirla())) return false
  try {
    muadilHepsi.value = false
    muadil.value = await muadilOner(katalogBarkod(barkod.value), il.value.trim(), konum.value, ilce.value.trim())
    await kalemleriYukle()
    return true
  } catch (e) {
    hata.value = e.mesaj || 'Muadil alınamadı.'
    return false
  }
}

async function muadilBak() {
  if (await muadilleriYukle()) await muadileKaydir()
}

async function ayirt(eczaneKodu, hedefBarkod = barkod.value) {
  if (hastaKayitlari.value && !seciliHasta.value) {
    bildir('Önce işlem yapılacak kişiyi seç.', 'hata')
    return
  }
  try {
    const kod = hedefBarkod.trim()
    const c = await ilacAyirt(kod, eczaneKodu, kalemIdIcin(kod))
    bildir(`Ayırtma alındı: ${c.ayirtmaKodu} · ${c.sureDakika ?? 60} dk`)
    await ayirtlariYukle()
  } catch (e) {
    bildir(e.mesaj || 'Ayırtma yapılamadı.', 'hata')
  }
}

async function ayirtlariYukle() {
  if (!hastaKayitlari.value) {
    ayirtmalar.value = []
    return
  }
  try {
    const y = await hastaAyirtmalari()
    ayirtmalar.value = y.ayirtmalar ?? []
  } catch {
    ayirtmalar.value = []
  }
}

async function iptal(kod) {
  try {
    await ayirtmaIptal(kod)
    bildir('Ayırtma iptal edildi.')
    await ayirtlariYukle()
  } catch (e) {
    bildir(radarHata(e, 'İptal edilemedi.'), 'hata')
  } finally {
    iptalOnay.value = ''
  }
}

async function kuyrukYukle() {
  if (!eczaci.value && !admin.value) {
    eczaneKuyruk.value = []
    return
  }
  if (admin.value && !secilenEczane.value) {
    eczaneKuyruk.value = []
    return
  }
  try {
    const y = await eczaneAyirtmalari(admin.value ? secilenEczane.value : undefined)
    eczaneKuyruk.value = y.ayirtmalar ?? []
  } catch (e) {
    hata.value = e.mesaj || 'Kuyruk alınamadı.'
  }
}

async function eczaciIslem(kod, islem) {
  try {
    const fn = { onayla: ayirtmaOnayla, reddet: ayirtmaReddet, teslim: ayirtmaTeslim }[islem]
    const c = await fn(kod)
    bildir(`${kod}: ${c.durum}`)
    await kuyrukYukle()
  } catch (e) {
    bildir(radarHata(e, 'İşlem yapılamadı.'), 'hata')
    await kuyrukYukle()
  }
}

async function eczaneStokBak() {
  if (!eczaci.value) return
  hata.value = ''
  try {
    eczaneStok.value = await eczaneStokOku(barkod.value.trim())
    eczaneStokAdet.value = String(eczaneStok.value.adet ?? 0)
  } catch (e) {
    eczaneStok.value = null
    hata.value = e.mesaj || 'Eczane stoğu alınamadı.'
  }
}

async function eczaneStokYaz() {
  if (!eczaci.value) return
  try {
    const c = await eczaneStokGuncelle(barkod.value.trim(), Number(eczaneStokAdet.value))
    bildir(`${c.eczaneKodu} stoğu ${c.adet} adet olarak yazıldı.`)
    await eczaneStokBak()
    if (il.value.trim()) await stokBak()
  } catch (e) {
    bildir(e.mesaj || 'Stok güncellenemedi.', 'hata')
  }
}

async function haritaYukle(sessiz = false) {
  if (!talepGorebilir.value) {
    harita.value = null
    return
  }
  try {
    harita.value = await talepHaritasi(talepIl.value.trim(), talepIlce.value.trim())
  } catch (e) {
    if (!sessiz) hata.value = e.mesaj || 'Talep haritası alınamadı.'
  }
}

async function eczaneleriYukle() {
  if (!admin.value && !eczaci.value) {
    eczaneler.value = []
    return
  }
  try {
    const y = await eczaneleriGetir()
    eczaneler.value = y.eczaneler ?? []
    if (!secilenEczane.value && eczaneler.value[0]) secilenEczane.value = eczaneler.value[0].eczaneKodu
    if (!yeniKullanici.value.eczaneKodu && eczaneler.value[0]) yeniKullanici.value.eczaneKodu = eczaneler.value[0].eczaneKodu
    if (eczaci.value && eczaneler.value[0] && !talepIl.value) {
      talepIl.value = eczaneler.value[0].il || ''
      const ayniIlce = eczaneler.value.every((e) => e.ilce === eczaneler.value[0].ilce)
      if (ayniIlce) talepIlce.value = eczaneler.value[0].ilce || ''
    }
  } catch (e) {
    hata.value = e.mesaj || 'Eczane listesi alınamadı.'
  }
}

async function kullaniciKaydet() {
  const k = yeniKullanici.value
  kullaniciNot.value = ''
  try {
    if (k.rol === 'DOKTOR' && (!k.brans.trim() || !k.diplomaNo.trim())) {
      kullaniciNot.value = 'Doktor için branş ve diploma no zorunludur.'
      return
    }
    if (k.rol === 'ECZACI' && !k.eczaneKodu) {
      kullaniciNot.value = 'Eczacı için eczane seçilmelidir.'
      return
    }
    const c = await kullaniciEkle({
      ad: k.ad.trim(),
      soyad: k.soyad.trim(),
      eposta: k.eposta.trim(),
      sifre: k.sifre,
      rol: k.rol,
      ...(k.telefon.trim() ? { telefon: k.telefon.trim() } : {}),
      ...(k.rol === 'DOKTOR' ? { brans: k.brans.trim(), diplomaNo: k.diplomaNo.trim(), ...(k.kurum.trim() ? { kurum: k.kurum.trim() } : {}) } : {}),
      ...(k.rol === 'ECZACI' ? { eczaneKodu: k.eczaneKodu } : {}),
    })
    kullaniciNot.value = `${c.ad} hesabı açıldı (${c.rol}${c.eczaneKodu ? ` · ${c.eczaneKodu}` : ''}). ${c.eposta} ve verdiğin şifreyle giriş yapabilir.`
    bildir(kullaniciNot.value)
    yeniKullanici.value = {
      rol: k.rol, ad: '', soyad: '', eposta: '', sifre: '', telefon: '',
      brans: '', kurum: '', diplomaNo: '', eczaneKodu: k.eczaneKodu,
    }
  } catch (e) {
    kullaniciNot.value = e.durum === 409
      ? (e.mesaj || 'Bu e-posta veya diploma no kayıtlı.')
      : (e.mesaj || 'Kullanıcı eklenemedi.')
    bildir(kullaniciNot.value, 'hata')
  }
}

async function belgeAra() {
  belgeNot.value = ''
  belgeArama.value = []
  try {
    const y = await ilacAra(belgeAd.value.trim())
    belgeArama.value = y.ilaclar ?? []
    if (!belgeArama.value.length) belgeNot.value = 'Bu ada uyan ilaç bulunamadı.'
  } catch (e) {
    belgeNot.value = e.mesaj || 'İlaç aranamadı.'
  }
}

function belgeIlacSec(ilac) {
  belgeIlac.value = ilac
  belgeArama.value = []
  belgeNot.value = ilac.resmiBelgeVar ? 'Bu ilaçta kayıtlı resmi belge var; kaydetmek metni günceller.' : ''
}

async function belgeKaydet() {
  belgeNot.value = ''
  if (!belgeIlac.value?.ilacId) {
    belgeNot.value = 'Önce ilaç seçin.'
    return
  }
  const govde = {
    belgeTuru: belgeTuru.value,
    metin: belgeMetin.value.trim(),
    ...(belgeUrl.value.trim() ? { kaynakUrl: belgeUrl.value.trim() } : {}),
    ...(belgeTarih.value ? { belgeTarihi: belgeTarih.value } : {}),
  }
  try {
    const c = await belgeYukle(belgeIlac.value.ilacId, govde)
    belgeNot.value = c.mesaj || 'Resmi belge kaydedildi.'
    belgeIlac.value = { ...belgeIlac.value, resmiBelgeVar: true }
    bildir(belgeNot.value)
  } catch (e) {
    belgeNot.value = e.mesaj || 'Belge kaydedilemedi.'
    bildir(belgeNot.value, 'hata')
  }
}

async function eczaneKaydet() {
  try {
    const c = await eczaneEkle({
      ad: yeniEczane.value.ad.trim(),
      il: yeniEczane.value.il.trim(),
      ilce: yeniEczane.value.ilce.trim(),
      ...(yeniEczane.value.telefon.trim() ? { telefon: yeniEczane.value.telefon.trim() } : {}),
    })
    bildir(`${c.ad} eklendi (${c.eczaneKodu}).`)
    yeniEczane.value = { ad: '', il: '', ilce: '', telefon: '' }
    secilenEczane.value = c.eczaneKodu
    await eczaneleriYukle()
  } catch (e) {
    bildir(e.mesaj || 'Eczane eklenemedi.', 'hata')
  }
}

async function adminStokYaz() {
  try {
    const c = await eczaneStokGuncelle(adminStokBarkod.value.trim(), Number(adminStokAdet.value), secilenEczane.value)
    bildir(`${c.eczaneKodu} stoğu ${c.adet} adet olarak yazıldı.`)
  } catch (e) {
    bildir(e.mesaj || 'Stok güncellenemedi.', 'hata')
  }
}

async function adminStokBak() {
  try {
    const c = await eczaneStokOku(adminStokBarkod.value.trim(), secilenEczane.value)
    adminStokAdet.value = String(c.adet ?? 0)
    bildir(`${c.eczaneAd}: ${c.ilacAd} · ${c.adet} adet`)
  } catch (e) {
    bildir(e.mesaj || 'Stok okunamadı.', 'hata')
  }
}

async function haberleriYukle() {
  if (!hastaKayitlari.value) {
    haberler.value = []
    return
  }
  try {
    const y = await haberVerListe()
    haberler.value = y.kayitlar ?? []
  } catch {
    haberler.value = []
  }
}

async function haberVer() {
  try {
    await haberVerKaydet({ barkod: barkod.value.trim(), il: il.value.trim(), ...(ilce.value.trim() ? { ilce: ilce.value.trim() } : {}) })
    bildir('Stok gelince haber verilecek.')
    await haberleriYukle()
  } catch (e) {
    bildir(e.mesaj || 'Kayıt açılamadı.', 'hata')
  }
}

async function haberIptal(id) {
  try {
    await haberVerIptal(id)
    await haberleriYukle()
  } catch (e) {
    bildir(e.mesaj || 'İptal edilemedi.', 'hata')
  }
}

function sesKes() {
  konusmayiKes()
  sesDurumu.value = ''
}

async function sesliOku() {
  const metin = ozet.value?.sesliMetin
  if (!metin) {
    bildir('Okunacak özet metni yok.', 'hata')
    return
  }
  sesDurumu.value = 'okuyor'
  const ok = await konusmayiBaslat(metin, {
    onstart: () => { sesDurumu.value = 'okuyor' },
    onend: () => { if (sesDurumu.value === 'okuyor') sesDurumu.value = '' },
    onerror: (m) => {
      sesDurumu.value = ''
      bildir(m || 'Sesli okuma başlatılamadı.', 'hata')
    },
  })
  if (!ok) {
    sesDurumu.value = ''
    bildir('Bu cihazda sesli okuma yok.', 'hata')
  }
}

function sesDuraklat() {
  if (sesDurumu.value !== 'okuyor') return
  konusmayiDuraklat()
  sesDurumu.value = 'duraklatildi'
}

function sesDevamEt() {
  if (sesDurumu.value !== 'duraklatildi') return
  sesDevam()
  sesDurumu.value = 'okuyor'
}

async function adaySec(ilac) {
  barkod.value = ilac.barkod
  ad.value = ilac.ad || ad.value
  await tani()
}

watch(ozet, () => sesKes())
watch(il, (v) => { if (String(v || '').trim()) ilElleGerekli.value = false })

async function hastalariYukle() {
  if (!hastaKayitlari.value) {
    hastalar.value = []
    hastalarYukleniyor.value = false
    return
  }
  hastalarYukleniyor.value = true
  try {
    hastalar.value = (await erisilenHastalar()).map((h) => ({
      ...h,
      etiket: h.iliski === 'KENDISI' ? `Kendim · ${h.ad}` : h.ad,
    }))
    const rol = oturumKullanici.value?.rol
    const kendi = hastalar.value.find((h) => h.iliski === 'KENDISI')
    const ilk = kendi || hastalar.value[0]
    if (!seciliHasta.value && ilk && ['YAKIN', 'HASTA', 'DOKTOR', 'ADMIN'].includes(rol)) {
      hastaDegisti(ilk.id)
    } else if (seciliHasta.value && !hastalar.value.some((h) => h.id === String(seciliHasta.value))) {
      if (ilk) hastaDegisti(ilk.id)
    }
  } catch {
    hastalar.value = []
  } finally {
    hastalarYukleniyor.value = false
  }
}

function hastaDegisti(id) {
  seciliHasta.value = id
  hastaSec(id)
  ayirtlariYukle()
  kalemleriYukle()
}

async function ilacYukle() {
  if (!girisVar.value) return
  ilacSekme.value = varsayilanSekme()
  const hastalarHazir = hastalariYukle()
  const konumHazir = (async () => {
    if (await konumIzniVarMi()) await konumAl({ sessiz: true })
    else konumDurum.value = 'Eczane araması için Konumu kullan’a bas; cihaz konum izni ister.'
  })()
  await hastalarHazir
  ayirtlariYukle()
  haberleriYukle()
  kalemleriYukle()
  await eczaneleriYukle()
  kuyrukYukle()
  haritaYukle(true)
  await konumHazir
}

onMounted(() => {
  ilacYukle()
  saat = setInterval(() => { simdi.value = Date.now() }, 1000)
})
watch(oturumKullanici, ilacYukle)
watch(secilenEczane, () => { if (admin.value) kuyrukYukle() })
watch(talepGorebilir, (gorebilir) => { if (!gorebilir) harita.value = null })

onUnmounted(() => {
  sesKes()
  clearInterval(saat)
})
</script>

<template>
  <div class="space-y-4">
  <KilitKatman v-if="!girisVar"
    baslik="İlaç ekranı kilitli"
    mesaj="İlaç tanıma, prospektüs ve stok bilgilerini görüntülemek için giriş yap.">
    <div class="rounded-2xl bg-yuzey p-4 shadow-sm">
      <div class="h-4 w-32 rounded bg-zemin" />
      <div class="mt-3 h-11 rounded-xl bg-zemin" />
      <div class="mt-2 h-11 rounded-xl bg-ana-acik" />
    </div>
    <div class="rounded-2xl bg-yuzey p-4 shadow-sm">
      <div class="h-4 w-40 rounded bg-zemin" />
      <div class="mt-3 h-16 rounded-xl bg-zemin" />
    </div>
  </KilitKatman>
  <template v-else>
  <p v-if="hata" class="rounded-xl bg-hata-acik px-4 py-3 text-sm text-hata" role="alert">{{ hata }}</p>
  <p v-if="not" class="rounded-xl bg-bilgi-acik px-4 py-3 text-sm text-bilgi">{{ not }}</p>
  <DerinKutu v-if="hastaKayitlari" class="liste-tasar" ikon="kisi" baslik="İşlem yapılacak kişi" alt-baslik="Kendiniz, yakını olduğunuz veya reçetesini yazdığınız hasta">
    <p v-if="hastalarYukleniyor && !hastalar.length" class="text-sm">Kişiler yükleniyor…</p>
    <select v-else-if="hastalar.length" :value="seciliHasta" class="w-full rounded-xl border border-cizgi bg-yuzey px-3 py-2.5 text-metin" @change="hastaDegisti($event.target.value)">
      <option v-for="h in hastalar" :key="h.id" :value="h.id">{{ h.etiket }}</option>
    </select>
    <p v-else-if="doktor || admin" class="text-sm">İşlem yapılacak hasta listesi boş. Kendi kaydınız veya reçete yazdığınız hastalar burada görünür.</p>
    <p v-else class="text-sm">İşlem yapılacak kişi bulunamadı.</p>
  </DerinKutu>
  <SekmeGrubu v-model="ilacSekme" :sekmeler="ilacSekmeler" />

  <template v-if="admin && ilacSekme === 'yonetim'">
  <Kart baslik="Eczane yönetimi" alt-baslik="Eczane ekle, seç ve stok yaz">
    <form class="space-y-2" @submit.prevent="eczaneKaydet">
      <input v-model="yeniEczane.ad" required maxlength="120" placeholder="Eczane adı" class="w-full rounded-xl border border-cizgi px-3 py-2.5" />
      <IlIlce v-model:il="yeniEczane.il" v-model:ilce="yeniEczane.ilce" zorunlu girdi="w-full min-w-0 rounded-xl border border-cizgi px-3 py-2.5" />
      <input v-model="yeniEczane.telefon" maxlength="20" placeholder="Telefon (isteğe bağlı)" class="w-full rounded-xl border border-cizgi px-3 py-2.5" />
      <Buton type="submit" tam-genislik>Eczane ekle</Buton>
    </form>
    <div class="mt-4 space-y-2">
      <label class="block text-xs text-soluk">Stok yazılacak eczane</label>
      <select v-model="secilenEczane" class="w-full min-w-0 rounded-xl border border-cizgi bg-yuzey px-3 py-2.5">
        <option v-for="e in eczaneler" :key="e.eczaneKodu" :value="e.eczaneKodu">{{ e.ad }} · {{ e.il }} / {{ e.ilce }} · {{ e.eczaneKodu }}</option>
      </select>
      <MetinAlani v-model="adminStokBarkod" inputmode="numeric" placeholder="Barkod" />
      <input v-model="adminStokAdet" inputmode="numeric" placeholder="Adet" class="w-full min-w-0 rounded-xl border border-cizgi px-3 py-2.5" />
      <div class="grid grid-cols-2 gap-2">
        <Buton tur="ikincil" tam-genislik class="min-w-0" @click="adminStokBak">Stoğu getir</Buton>
        <Buton tam-genislik class="min-w-0" @click="adminStokYaz">Stok yaz</Buton>
      </div>
    </div>
  </Kart>

  <Kart baslik="Kullanıcı ekle" alt-baslik="Doktor, eczacı veya admin hesabı; ilk şifreyi sen verirsin">
    <form class="space-y-2" @submit.prevent="kullaniciKaydet">
      <select v-model="yeniKullanici.rol" class="w-full rounded-xl border border-cizgi bg-yuzey px-3 py-2.5">
        <option value="DOKTOR">Doktor</option>
        <option value="ECZACI">Eczacı</option>
        <option value="ADMIN">Admin</option>
      </select>
      <div class="grid grid-cols-2 gap-2">
        <input v-model="yeniKullanici.ad" required maxlength="60" placeholder="Ad" class="rounded-xl border border-cizgi px-3 py-2.5" />
        <input v-model="yeniKullanici.soyad" required maxlength="60" placeholder="Soyad" class="rounded-xl border border-cizgi px-3 py-2.5" />
      </div>
      <input v-model="yeniKullanici.eposta" type="email" required placeholder="E-posta" class="w-full rounded-xl border border-cizgi px-3 py-2.5" />
      <SifreAlani v-model="yeniKullanici.sifre" required minlength="8" autocomplete="new-password" placeholder="İlk şifre (en az 8 karakter)" class="w-full rounded-xl border border-cizgi px-3 py-2.5" />
      <input v-model="yeniKullanici.telefon" maxlength="20" placeholder="Telefon (isteğe bağlı)" class="w-full rounded-xl border border-cizgi px-3 py-2.5" />
      <template v-if="yeniKullanici.rol === 'DOKTOR'">
        <input v-model="yeniKullanici.brans" required maxlength="80" placeholder="Branş" class="w-full rounded-xl border border-cizgi px-3 py-2.5" />
        <input v-model="yeniKullanici.kurum" maxlength="120" placeholder="Kurum (isteğe bağlı)" class="w-full rounded-xl border border-cizgi px-3 py-2.5" />
        <input v-model="yeniKullanici.diplomaNo" required maxlength="20" placeholder="Diploma no" class="w-full rounded-xl border border-cizgi px-3 py-2.5" />
      </template>
      <select v-if="yeniKullanici.rol === 'ECZACI'" v-model="yeniKullanici.eczaneKodu" required class="w-full rounded-xl border border-cizgi bg-yuzey px-3 py-2.5">
        <option value="" disabled>Eczane seç</option>
        <option v-for="e in eczaneler" :key="e.eczaneKodu" :value="e.eczaneKodu">{{ e.ad }} · {{ e.il }} / {{ e.ilce }} · {{ e.eczaneKodu }}</option>
      </select>
      <Buton type="submit" tam-genislik>Hesap oluştur</Buton>
    </form>
    <p v-if="kullaniciNot" class="mt-2 text-sm text-ana-koyu">{{ kullaniciNot }}</p>
  </Kart>

  <Kart baslik="Resmi prospektüs belgesi" alt-baslik="İlaç ilk açılınca TİTCK KT metni alınır; gerekirse buradan elle yazılır">
    <form class="space-y-2" @submit.prevent="belgeAra">
      <div class="flex gap-2">
        <MetinAlani v-model="belgeAd" placeholder="İlaç adı (en az 2 harf)" />
        <Buton type="submit" tur="ikincil">Ara</Buton>
      </div>
    </form>
    <ul v-if="belgeArama.length" class="mt-2 divide-y divide-cizgi">
      <li v-for="i in belgeArama" :key="i.ilacId">
        <button type="button" class="w-full py-2 text-left text-sm" @click="belgeIlacSec(i)">
          {{ i.ad }} · {{ i.barkod }}
          <span class="text-xs text-soluk">{{ i.resmiBelgeVar ? ' · belge var' : ' · belge yok' }}</span>
        </button>
      </li>
    </ul>
    <form v-if="belgeIlac" class="mt-3 space-y-2" @submit.prevent="belgeKaydet">
      <p class="text-sm">{{ belgeIlac.ad }} · {{ belgeIlac.barkod }}</p>
      <select v-model="belgeTuru" class="w-full rounded-xl border border-cizgi bg-yuzey px-3 py-2.5">
        <option value="KT">Kullanma Talimatı (KT)</option>
        <option value="KUB">Kısa Ürün Bilgisi (KÜB)</option>
      </select>
      <textarea v-model="belgeMetin" required minlength="50" rows="8" placeholder="TİTCK’dan alınan resmi metin (en az 50 karakter)" class="w-full rounded-xl border border-cizgi bg-yuzey px-3 py-2.5 text-sm"></textarea>
      <input v-model="belgeUrl" type="url" placeholder="Kaynak adres (https://..., isteğe bağlı)" class="w-full rounded-xl border border-cizgi px-3 py-2.5 text-sm" />
      <input v-model="belgeTarih" type="date" class="w-full rounded-xl border border-cizgi px-3 py-2.5 text-sm" />
      <Buton type="submit" tam-genislik>Belgeyi kaydet</Buton>
    </form>
    <p v-if="belgeNot" class="mt-2 text-sm text-ana-koyu">{{ belgeNot }}</p>
  </Kart>

  <Kart baslik="Seçili eczane ayırtmaları" alt-baslik="Rezerve ilaçlar; işlem eczacı kuyruğundadır">
    <ul v-if="eczaneKuyruk.length" class="divide-y divide-cizgi">
      <li v-for="a in eczaneKuyruk" :key="a.ayirtmaKodu" class="py-3 text-sm">
        <p class="font-medium">{{ a.ilacAd }} · {{ a.adet }} adet</p>
        <p class="text-xs text-soluk">{{ a.ayirtmaKodu }} · {{ a.durum }} · {{ a.kalanDakika }} dk · {{ a.hastaAdSoyad || `hasta ${a.hastaId}` }}</p>
      </li>
    </ul>
    <BosDurum v-else mesaj="Bu eczanede açık ayırtma yok." />
  </Kart>
  </template>

  <template v-if="eczaci && ilacSekme === 'kuyruk'">
  <Kart baslik="Eczane kuyruğu" alt-baslik="Bekleyen ve onaylı ayırtmalar">
    <ul v-if="eczaneKuyruk.length" class="divide-y divide-cizgi">
      <li v-for="a in eczaneKuyruk" :key="a.ayirtmaKodu" class="py-3 text-sm">
        <p class="font-medium">{{ a.ilacAd }} · {{ a.adet }} adet</p>
        <p class="text-xs text-soluk">{{ a.ayirtmaKodu }} · {{ a.durum }} · {{ a.kalanDakika }} dk · {{ a.hastaAdSoyad || `hasta ${a.hastaId}` }}</p>
        <div class="mt-2 flex flex-wrap gap-2">
          <Buton v-if="a.durum === 'BEKLIYOR'" tur="ikincil" class="!px-3 !py-1 text-xs" @click="eczaciIslem(a.ayirtmaKodu, 'onayla')">Onayla</Buton>
          <Buton v-if="a.durum === 'ONAYLANDI'" tur="ikincil" class="!px-3 !py-1 text-xs" @click="eczaciIslem(a.ayirtmaKodu, 'teslim')">Teslim</Buton>
          <Buton tur="ikincil" class="!px-3 !py-1 text-xs" @click="eczaciIslem(a.ayirtmaKodu, 'reddet')">Reddet</Buton>
        </div>
      </li>
    </ul>
    <BosDurum v-else mesaj="Açık ayırtma yok." />
  </Kart>

  <Kart baslik="Eczane stoğu" alt-baslik="Stok eczanenin malıdır; adedi siz yazarsınız">
    <form class="space-y-3" @submit.prevent="eczaneStokBak">
      <MetinAlani v-model="barkod" inputmode="numeric" placeholder="Barkod" />
      <Buton type="submit" tur="ikincil" tam-genislik>Stoğu getir</Buton>
    </form>
    <div v-if="eczaneStok" class="mt-3 space-y-2">
      <p class="text-sm">{{ eczaneStok.ilacAd }} · {{ eczaneStok.eczaneAd }} ({{ eczaneStok.eczaneKodu }})</p>
      <p class="text-xs text-soluk">Kayıtlı fiziksel stok: {{ eczaneStok.adet }} adet</p>
      <input v-model="eczaneStokAdet" inputmode="numeric" placeholder="Yeni adet" class="w-full min-w-0 rounded-xl border border-cizgi px-3 py-2.5" />
      <Buton tam-genislik @click="eczaneStokYaz">Stok yaz</Buton>
    </div>
  </Kart>
  </template>

  <template v-if="ilacSekme === 'tanima'">
  <DerinKutu class="liste-tasar" ikon="barkod" baslik="İlaç tanıma" alt-baslik="Kamera, barkod veya ad ile bul">
    <img src="/kapsul.png" alt="" class="pointer-events-none absolute -right-4 -top-4 w-24 opacity-50" />
    <div class="relative space-y-3">
      <button type="button"
        class="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-white font-semibold text-[#b81b36] shadow-lg transition active:scale-[0.99]"
        @click="kameraAcik = true">
        <Ikon ad="kamera" /> Kamera ile tara
      </button>
      <KameraTarayici v-if="kameraAcik" @sonuc="kameraSonuc" @hata="(m) => hata = m" @kapat="kameraAcik = false" />

      <div class="derin-ic space-y-3 p-3">
        <form @submit.prevent="tani">
          <p class="mb-1 text-xs font-medium text-white/90">Barkod numarası</p>
          <div class="flex gap-2">
            <MetinAlani v-model="barkod" inputmode="numeric" placeholder="Örn. 8699…" />
            <button type="submit" class="shrink-0 rounded-xl border border-white/60 bg-white/15 px-4 text-sm font-semibold active:bg-white/30">Tanı</button>
          </div>
        </form>
        <form @submit.prevent="ara">
          <p class="mb-1 text-xs font-medium text-white/90">İlaç adı</p>
          <div class="flex gap-2">
            <MetinAlani v-model="ad" autocomplete="off" placeholder="İlaç adını yaz, örn. Parol" @update:model-value="adYazildi" />
            <button type="submit" class="shrink-0 rounded-xl border border-white/60 bg-white/15 px-4 text-sm font-semibold active:bg-white/30">Ara</button>
          </div>
        </form>
        <ul v-if="arama.length" class="max-h-80 divide-y divide-cizgi overflow-y-auto rounded-xl bg-yuzey text-metin shadow-lg" aria-label="Bulunan ilaçlar">
          <li v-for="i in arama" :key="i.ilacId || i.barkod">
            <button type="button" class="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left active:bg-ana-acik" @click="adaySec(i)">
              <Ikon ad="hap" :boyut="20" class="shrink-0 text-ana" />
              <span class="min-w-0 flex-1">
                <span class="block text-sm font-medium">{{ i.ad }}</span>
                <span class="block text-xs text-soluk">{{ i.barkod }}</span>
              </span>
              <span class="text-ana" aria-hidden="true">›</span>
            </button>
          </li>
        </ul>
        <p v-else-if="oneriYok" class="text-xs text-white/90" role="status">Bu ada uyan ilaç bulunamadı.</p>
      </div>

      <div class="derin-ic p-3">
        <p class="mb-1 text-xs font-medium text-white/90">Eczane araması için yer</p>
        <IlIlce v-model:il="il" v-model:ilce="ilce" stok-il girdi="w-full min-w-0 rounded-xl px-3 py-2.5 text-sm" />
        <div class="mt-2 flex items-center justify-between gap-2">
          <p class="min-w-0 flex-1 text-xs text-white/90">{{ konumDurum || 'Konumunu kullan veya ili yaz.' }}</p>
          <button type="button" class="min-h-10 shrink-0 rounded-xl border border-white/60 bg-white/15 px-3 text-xs font-semibold active:bg-white/30" @click="konumAl()">Konumu kullan</button>
        </div>
        <p v-if="ilElleGerekli" class="mt-2 text-xs font-semibold">⚠ Konum kullanılamadı. Eczane araması için ili elle yaz.</p>
      </div>
        <p class="text-xs text-white/85">Ad ile aramak için adı yazıp Ara’ya bas. Bulunan ilacın adı yazılır; stok yoksa muadiller gelir.</p>
    </div>
  </DerinKutu>

  <Kart v-if="sonuc?.ilac">
    <div class="flex items-start gap-3">
      <div class="shrink-0 rounded-2xl bg-ana-acik p-3 text-ana"><Ikon ad="hap" /></div>
      <div class="min-w-0">
        <h2 class="text-lg font-semibold leading-tight">{{ sonuc.ilac.ad }}</h2>
        <p class="text-sm text-soluk">{{ sonuc.ilac.etkenMadde }}</p>
        <p class="mt-1 text-xs text-soluk">{{ sonuc.ilac.form }} {{ sonuc.ilac.doz }} · {{ sonuc.ilac.uretici }}</p>
      </div>
    </div>
    <ul v-if="sonuc.uyarilar?.length" class="mt-3 space-y-1 rounded-xl bg-uyari-acik px-3 py-2 text-sm text-uyari">
      <li v-for="u in sonuc.uyarilar" :key="u.kod">{{ u.mesaj }}</li>
    </ul>
    <div class="mt-4 rounded-xl bg-zemin p-3">
      <p class="mb-2 text-sm font-medium">Nerede arayalım?</p>
      <IlIlce v-model:il="il" v-model:ilce="ilce" stok-il il-baslik="İl" ilce-baslik="İlçe (isteğe bağlı)" ilce-yer="Talep kaydı için" girdi="w-full min-w-0 rounded-xl border border-cizgi px-3 py-2 text-sm" />
      <p v-if="ilElleGerekli" class="mt-2 text-xs text-uyari">Konum kullanılamadı. Eczane araması için ili elle yaz.</p>
      <p class="mt-2 text-xs text-soluk">{{ ilce.trim() ? `Stok ${bolgeMetni()} eczanelerinde aranır.` : 'Stok yazdığın ildeki eczanelerde aranır.' }} İlçe yazılırsa stok yokken karşılanmayan talep kaydı açılır.</p>
      <p v-if="konumDurum" class="mt-1 text-xs text-soluk">{{ konumDurum }}</p>
      <p v-if="konum" class="mt-1 text-xs text-soluk">Konum alındı; mesafe sıralaması kullanılacak.</p>
    </div>
    <div class="mt-3 grid grid-cols-2 gap-2">
      <Buton @click="stokSor()">Stok sor</Buton>
      <Buton tur="ikincil" @click="muadilBak">Muadil sor</Buton>
    </div>
    <Buton v-if="!eczaci" class="mt-1" tur="hayalet" tam-genislik @click="haberVer">Stok gelince haber ver</Buton>
  </Kart>

  <Kart v-if="ozet" baslik="Prospektüs özeti" :alt-baslik="ozet.kaynak?.aciklama">
    <div class="space-y-3 text-sm">
      <p v-if="/OpenFDA/.test(ozet.kaynak?.aciklama ?? '')" class="rounded-xl bg-uyari-acik px-3 py-2 text-uyari">Bu metin ABD kaynaklı{{ ozet.uretim?.yontem === 'AI' ? '' : ' ve İngilizcedir' }}. Türkiye'deki ilacın kullanımı ve dozu farklı olabilir; kutudaki talimata veya eczacına bak.</p>
      <div v-if="ozet.ozet?.neIcinKullanilir">
        <h3 class="text-xs font-semibold text-ana">Ne için kullanılır?</h3>
        <p class="mt-0.5">{{ ozet.ozet?.neIcinKullanilir }}</p>
      </div>
      <div v-if="ozet.ozet?.nasilKullanilir || ozet.ozet?.acTok">
        <h3 class="text-xs font-semibold text-ana">Nasıl kullanılır?</h3>
        <p v-if="ozet.ozet?.nasilKullanilir" class="mt-0.5">{{ ozet.ozet?.nasilKullanilir }}</p>
        <p v-if="ozet.ozet?.acTok" class="mt-1.5 inline-flex rounded-full bg-bilgi-acik px-3 py-1 text-xs font-medium text-bilgi">{{ AC_TOK[ozet.ozet.acTok] || ozet.ozet.acTok }}</p>
      </div>
      <div v-if="ozet.ozet?.onemliUyarilar?.length" class="rounded-xl bg-uyari-acik px-3 py-2 text-uyari">
        <h3 class="text-xs font-semibold">⚠ Önemli uyarılar</h3>
        <ul class="mt-0.5 list-disc pl-5">
          <li v-for="u in ozet.ozet.onemliUyarilar" :key="u">{{ u }}</li>
        </ul>
      </div>
      <div v-if="ozet.ozet?.hemenDoktoraBasvurun?.length" class="rounded-xl bg-hata-acik px-3 py-2 text-hata">
        <h3 class="text-xs font-semibold">Hemen doktora başvur</h3>
        <p class="mt-0.5">{{ ozet.ozet.hemenDoktoraBasvurun.join(', ') }}</p>
      </div>
      <div v-if="ozet.ozet?.kimlerKullanmamali?.length">
        <h3 class="text-xs font-semibold text-ana">Kimler kullanmamalı?</h3>
        <p class="mt-0.5">{{ ozet.ozet.kimlerKullanmamali.join(', ') }}</p>
      </div>
      <div v-if="ozet.ozet?.sikYanEtkiler?.length">
        <h3 class="text-xs font-semibold text-ana">Sık yan etkiler</h3>
        <ul class="mt-1 flex flex-wrap gap-1.5">
          <li v-for="y in ozet.ozet.sikYanEtkiler" :key="y" class="rounded-xl bg-zemin px-2.5 py-1 text-xs">{{ y }}</li>
        </ul>
      </div>
      <div v-if="ozet.ozet?.etkilesimler?.length">
        <h3 class="text-xs font-semibold text-ana">Etkileşimler</h3>
        <p class="mt-0.5">{{ ozet.ozet.etkilesimler.join(', ') }}</p>
      </div>
      <div v-if="ozet.ozet?.saklama">
        <h3 class="text-xs font-semibold text-ana">Saklama</h3>
        <p class="mt-0.5">{{ ozet.ozet.saklama }}</p>
      </div>
    </div>
    <div class="mt-4 flex flex-wrap items-center gap-2">
      <Buton tur="ikincil" @click="sesliOku">{{ sesDurumu ? 'Baştan başla' : 'Başla' }}</Buton>
      <Buton tur="ikincil" :disabled="sesDurumu !== 'okuyor'" @click="sesDuraklat">Durdur</Buton>
      <Buton tur="ikincil" :disabled="sesDurumu !== 'duraklatildi'" @click="sesDevamEt">Devam et</Buton>
      <span v-if="sesDurumu" class="text-xs text-soluk" role="status">{{ sesDurumu === 'okuyor' ? 'Okunuyor…' : 'Durduruldu' }}</span>
    </div>
    <form class="mt-4 rounded-xl bg-zemin p-3" @submit.prevent="sohbetSor">
      <label for="ilac-soru" class="block text-sm font-medium">Prospektüse sor</label>
      <div class="mt-2 flex gap-2">
        <input id="ilac-soru" v-model="sohbetSoru" maxlength="1000" placeholder="Bu ilaç ne için kullanılır?" class="min-w-0 flex-1 rounded-xl border border-cizgi px-3 py-2 text-sm" />
        <Buton type="submit" :disabled="sohbetYukleniyor || !sohbetSoru.trim()">{{ sohbetYukleniyor ? 'Yanıtlanıyor…' : 'Sor' }}</Buton>
      </div>
      <p v-if="sohbetHata" class="mt-2 text-sm text-hata">{{ sohbetHata }}</p>
      <p v-if="sohbetCevap" class="mt-3 whitespace-pre-wrap rounded-xl bg-yuzey px-3 py-2 text-sm">{{ sohbetCevap }}</p>
    </form>
    <p v-if="ozet.uyari" class="mt-3 text-xs text-soluk">{{ ozet.uyari }}</p>
  </Kart>
  <p v-else-if="ozetHata" class="rounded-xl bg-uyari-acik px-4 py-3 text-sm text-uyari">{{ ozetHata }}</p>

  <Kart v-if="stok" id="stok-sonuc" baslik="Eczane stoğu" :alt-baslik="stok.ilac?.ad" :class="stokVurgu && 'kart-vurgu'">
    <p class="mb-2 text-sm">{{ stokOzetMetni() }}</p>
    <div v-if="ilGeneliOneri" class="mb-3 rounded-xl bg-uyari-acik px-3 py-2 text-sm">
      <p v-if="ilGeneliOneri.n > 0">{{ ilGeneliOneri.ilce }} içinde stok yok. {{ ilGeneliOneri.il }} genelinde {{ ilGeneliOneri.n }} eczanede stok var. İl genelinde bakmak ister misiniz?</p>
      <p v-else-if="ilGeneliOneri.n === 0">{{ ilGeneliOneri.ilce }} içinde stok yok. {{ ilGeneliOneri.il }} genelinde de stoklu eczane yok.</p>
      <p v-else>{{ ilGeneliOneri.ilce }} içinde stok yok. {{ ilGeneliOneri.il }} genelinde bakmak ister misiniz?</p>
      <Buton v-if="ilGeneliOneri.n !== 0" class="mt-2" tur="ikincil" tam-genislik @click="ilGenelindeBak">İl genelinde bak</Buton>
    </div>
    <p v-if="!ilce.trim()" class="mb-3 text-xs text-soluk">İlçe yazılmadı. Bu sorguda karşılanmayan talep kaydı açılmaz.</p>
    <div v-if="kalemlerIcin(barkod).length > 1" class="mb-3">
      <label class="mb-1 block text-xs text-soluk">Bu ilaç için birden fazla reçete kalemi var</label>
      <select v-model="secilenKalem[barkod]" class="w-full rounded-xl border border-cizgi px-3 py-2 text-sm">
        <option v-for="k in kalemlerIcin(barkod)" :key="k.receteKalemId" :value="k.receteKalemId">
          {{ k.ilacAd }} · kalan {{ k.kalanAdet }} · {{ k.bitisTarihi }}
        </option>
      </select>
    </div>
    <p v-else-if="kalemlerIcin(barkod).length === 1" class="mb-3 text-xs text-soluk">
      Ayırtma reçete kalemine bağlanacak; teslimde hasta stoğu artar.
    </p>
    <template v-if="stok.eczaneler?.length">
      <SekmeGrubu v-model="gorunum" class="mb-3" :sekmeler="[{ deger: 'liste', etiket: 'Liste' }, { deger: 'harita', etiket: 'Harita' }]" />
      <ul v-if="gorunum === 'liste'" class="space-y-2">
        <li v-for="e in stok.eczaneler" :key="e.eczaneKodu" class="flex items-center gap-3 rounded-xl bg-zemin px-3 py-2.5 text-sm">
          <div class="min-w-0 flex-1">
            <p class="font-medium">
              {{ e.ad }}
              <span v-if="e.onerilenMi" class="ml-1 rounded-full bg-bilgi-acik px-2 py-0.5 text-xs font-medium text-bilgi">Önerilen</span>
            </p>
            <p class="text-xs text-soluk">
              {{ e.ilce }}
              <span v-if="e.nobetciMi"> · nöbetçi</span>
              <span v-if="e.mesafeKm != null"> · {{ e.mesafeKm }} km</span>
              <span v-if="e.guvenSkoru != null"> · güven {{ e.guvenSkoru }}</span>
            </p>
          </div>
          <span class="shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold" :class="e.adet > 0 ? 'bg-basari-acik text-basari' : 'bg-yuzey text-soluk'">{{ e.adet }} adet</span>
          <Buton v-if="e.adet > 0 && ayirtEdebilir" class="shrink-0 !px-3 text-xs" @click="ayirt(e.eczaneKodu)">Ayırt</Buton>
        </li>
      </ul>
      <EczaneHaritasi v-else :eczaneler="stok.eczaneler" :ayirt-acik="ayirtEdebilir" @ayirt="ayirt" />
    </template>
    <BosDurum v-else :mesaj="`${bolgeMetni() || 'Seçilen il'} içinde eczane listesi yok.`" />
  </Kart>

  <Kart v-if="muadil && !muadil.muadiller?.length" id="muadiller" baslik="Muadiller" alt-baslik="Aynı etken maddeye sahip diğer ilaçlar" :class="muadilVurgu && 'kart-vurgu'">
    <BosDurum mesaj="Bu ilaç için kayıtlı muadil yok." />
  </Kart>
  <Kart v-if="muadil?.muadiller?.length" id="muadiller" baslik="Muadiller" alt-baslik="Aynı etken maddeye sahip diğer ilaçlar" :class="muadilVurgu && 'kart-vurgu'">
    <ul class="space-y-3 text-sm">
      <li v-for="m in gosterilenMuadiller" :key="m.barkod" class="rounded-xl bg-zemin p-3">
        <div class="flex items-center gap-3">
          <Ikon ad="hap" :boyut="20" class="shrink-0 text-ana" />
          <div class="min-w-0 flex-1">
            <p class="font-medium">{{ m.ad }}</p>
            <p class="text-xs text-soluk">{{ stokluEczaneMetni(m.eczaneler) }}</p>
          </div>
          <Buton tur="ikincil" class="shrink-0 !px-3 text-xs" @click="muadilStokSor(m)">Stok sor</Buton>
        </div>
        <div v-if="kalemlerIcin(m.barkod).length > 1" class="mt-2">
          <select v-model="secilenKalem[m.barkod]" class="w-full rounded-xl border border-cizgi px-3 py-2 text-sm">
            <option v-for="k in kalemlerIcin(m.barkod)" :key="k.receteKalemId" :value="k.receteKalemId">
              {{ k.ilacAd }} · kalan {{ k.kalanAdet }}
            </option>
          </select>
        </div>
        <ul v-if="m.eczaneler?.length" class="mt-3 space-y-2">
          <li v-for="e in m.eczaneler" :key="e.eczaneKodu" class="flex items-center gap-2 rounded-xl bg-yuzey px-3 py-2">
            <span class="min-w-0 flex-1">
              {{ e.ad }}
              <span v-if="e.onerilenMi" class="block text-xs font-medium text-bilgi">Önerilen</span>
            </span>
            <span class="shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold" :class="e.adet > 0 ? 'bg-basari-acik text-basari' : 'bg-zemin text-soluk'">{{ e.adet }} adet</span>
            <Buton v-if="e.adet > 0 && ayirtEdebilir" class="shrink-0 !px-3 text-xs" @click="ayirt(e.eczaneKodu, m.barkod)">Ayırt</Buton>
          </li>
        </ul>
      </li>
    </ul>
    <Buton v-if="siraliMuadiller.length > 8 && !muadilHepsi" class="mt-3" tur="ikincil" tam-genislik @click="muadilHepsi = true">
      Tüm muadilleri göster ({{ siraliMuadiller.length }})
    </Buton>
  </Kart>

  </template>

  <template v-if="hastaKayitlari && ilacSekme === 'kayitlar'">
  <BosDurum v-if="!ayirtmalar.length && !haberler.length" mesaj="Bu hasta için ayırtma veya haber ver kaydı yok." />
  <Kart v-if="ayirtmalar.length" :baslik="ayirtmaBaslik" alt-baslik="Son 30 gün">
    <p v-if="ayirtmalar.length > gosterilenAyirtmalar.length" class="mb-2 text-xs text-soluk">
      En yeni {{ gosterilenAyirtmalar.length }} kayıt gösteriliyor (toplam {{ ayirtmalar.length }}).
    </p>
    <ul class="divide-y divide-cizgi">
      <li v-for="a in gosterilenAyirtmalar" :key="a.ayirtmaKodu" class="py-3 text-sm">
        <div class="flex items-start justify-between gap-2">
          <div>
            <p class="font-medium">{{ a.ilacAd || a.barkod }}</p>
            <p class="text-xs text-soluk">{{ a.eczaneAd || a.eczaneKodu }} · {{ a.adet }} adet · {{ a.ayirtmaKodu }}</p>
          </div>
          <Rozet :durum="a.durum" />
        </div>
        <p v-if="AKTIF_AYIRTMA.includes(a.durum)" class="mt-1 text-xs" :class="kalanDk(a) <= 10 ? 'text-uyari' : 'text-soluk'">
          {{ kalanDk(a) }} dk kaldı
        </p>
        <div v-if="AKTIF_AYIRTMA.includes(a.durum)" class="mt-2">
          <Buton v-if="iptalOnay !== a.ayirtmaKodu" tur="hayalet" class="!px-3 !py-1 text-xs" @click="iptalOnay = a.ayirtmaKodu">İptal et</Buton>
          <div v-else class="flex flex-wrap items-center gap-2 text-xs">
            <span>Ayırtma iptal edilsin mi?</span>
            <Buton class="!px-3 !py-1 text-xs" @click="iptal(a.ayirtmaKodu)">Evet, iptal et</Buton>
            <Buton tur="ikincil" class="!px-3 !py-1 text-xs" @click="iptalOnay = ''">Vazgeç</Buton>
          </div>
        </div>
      </li>
    </ul>
  </Kart>

  <Kart v-if="haberler.length" baslik="Haber ver kayıtlarım">
    <ul class="divide-y divide-cizgi text-sm">
      <li v-for="h in haberler" :key="h.haberVerId" class="flex items-center justify-between py-2">
        <span>{{ h.ilacAd || h.barkod }} · {{ h.il }} {{ h.ilce || '' }} · {{ h.durum }}</span>
        <button v-if="h.durum === 'AKTIF'" type="button" class="text-xs text-hata" @click="haberIptal(h.haberVerId)">İptal</button>
      </li>
    </ul>
  </Kart>
  </template>

  <Kart v-if="talepGorebilir && ilacSekme === 'talepler'" baslik="Karşılanmayan talep listesi" :alt-baslik="eczaci ? 'Eczanenizin il / ilçesindeki stokta bulunamayan ilaçlar' : 'İl / ilçe bazında stokta bulunamayan ilaçlar'">
    <p class="mb-3 text-sm text-soluk">Bu kayıtlar il / ilçe bazında bir listedir. Karşılanmayan talep kaydı için ilçe gerekir; ilçe boşken talep yazılmaz.</p>
    <IlIlce v-model:il="talepIl" v-model:ilce="talepIlce" class="mb-3" il-yer="İl (boşsa tümü)" girdi="w-full min-w-0 rounded-xl border border-cizgi px-3 py-2 text-sm" />
    <p v-if="!talepIlce.trim()" class="mb-3 text-sm text-uyari">İlçe yazılmadı. Stok sorgusunda karşılanmayan talep bu yüzden kaydedilmez.</p>
    <Buton tur="ikincil" tam-genislik @click="haritaYukle()">Listeyi getir</Buton>
    <TalepHaritasi v-if="harita?.talepler?.length" class="mt-3" :talepler="harita.talepler" />
    <ul v-if="harita?.talepler?.length" class="mt-3 divide-y divide-cizgi text-sm">
      <li v-for="t in harita.talepler" :key="`${t.il}-${t.ilce}-${t.ilacId}`" class="py-2">
        <p class="font-medium">{{ t.ilacAd }}</p>
        <p class="text-xs text-soluk">{{ t.il }} / {{ t.ilce }} · {{ t.karsilanmayanSayisi }} karşılanmayan</p>
      </li>
    </ul>
    <BosDurum v-else-if="harita" mesaj="Bu bölgede kayıtlı karşılanmayan talep yok." />
  </Kart>
  </template>
  </div>
</template>
