<script setup>
// Sağ üstteki zil: basınca küçük balonda bildirimler, bir bildirime basınca ayrıntısı açılır.
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import Ikon from './Ikon.vue'
import Rozet from './Rozet.vue'
import { bildir } from '../yardimci/anlik'
import { gunAnahtari, gunEkle } from '../yardimci/dozZamani'
import { hepsiOkundu, kutuYenile, liste, okunduYap, okunmamisSayisi, panelAcik } from '../yardimci/bildirimKutusu'
import { dozAlindi } from '../api/doz'

const rota = useRoute()
const acikId = ref('')
const hata = ref('')
const yukleniyor = ref(false)
const simdi = ref(new Date())

watch(panelAcik, async (a) => {
  if (!a) return
  acikId.value = ''
  hata.value = ''
  simdi.value = new Date()
  yukleniyor.value = true
  try { await kutuYenile() } catch (e) { hata.value = e.mesaj || 'Bildirimler alınamadı.' }
  yukleniyor.value = false
})
watch(() => rota.fullPath, () => { panelAcik.value = false })
const tus = (e) => { if (e.key === 'Escape') panelAcik.value = false }
onMounted(() => document.addEventListener('keydown', tus))
onUnmounted(() => document.removeEventListener('keydown', tus))

const bugun = computed(() => gunAnahtari(simdi.value))
const gruplar = computed(() => [
  { ad: 'Güncel', liste: liste.value.filter((b) => b.zaman.slice(0, 10) >= bugun.value) },
  { ad: 'Geçmiş', liste: liste.value.filter((b) => b.zaman.slice(0, 10) < bugun.value) },
].filter((g) => g.liste.length))

const gunYaz = (z) => {
  const g = z.slice(0, 10)
  if (g === bugun.value) return 'Bugün'
  if (g === gunEkle(bugun.value, -1)) return 'Dün'
  return new Date(`${g}T00:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })
}
const zamanYaz = (z) => `${gunYaz(z)} ${z.slice(11, 16)}`
function hedef(b) {
  if (b.doz?.kisi) return ['/takip?sekme=yakin', 'Yakınının durumunu aç']
  return { RAPOR: ['/takip?sekme=rapor', 'Raporlarımı aç'], VITAL: ['/takip?sekme=vital', 'Ölçümlerimi aç'], STOK: ['/takip?sekme=ilac', 'İlaçlarımı aç'], SISTEM: null }[b.tur]
    ?? (b.tur === 'SISTEM' ? null : ['/takvim', 'Takvimde aç'])
}
async function dokun(b) {
  acikId.value = acikId.value === b.id ? '' : b.id
  if (acikId.value) try { await okunduYap(b) } catch { /* sonraki açılışta yeniden denenir */ }
}
async function hepsi() {
  try { await hepsiOkundu() } catch (e) { bildir(e.mesaj || 'İşaretlenemedi.', 'hata') }
}
function dozIdBul(b) {
  if (b.dozId) return String(b.dozId)
  const m = String(b.id || '').match(/^doz-(\d+)-/)
  return m ? m[1] : ''
}
async function aldim(b) {
  const id = dozIdBul(b)
  if (!id) return
  try {
    const c = await dozAlindi(id)
    bildir(c.mesaj || 'Doz alındı.')
    panelAcik.value = false
  } catch (e) { bildir(e.mesaj || 'Doz işaretlenemedi.', 'hata') }
}
</script>

<template>
  <div>
    <button type="button" class="relative flex h-11 w-11 items-center justify-center rounded-full active:bg-white/20" aria-haspopup="dialog" :aria-expanded="panelAcik"
      :aria-label="okunmamisSayisi ? `Bildirimler, ${okunmamisSayisi} okunmamış` : 'Bildirimler'" @click="panelAcik = !panelAcik">
      <Ikon ad="zil" :boyut="25" />
      <span v-if="okunmamisSayisi" class="absolute right-0 top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-white px-1 text-[11px] font-bold leading-none text-[#b81b36]" aria-hidden="true">{{ okunmamisSayisi > 99 ? '99+' : okunmamisSayisi }}</span>
    </button>

    <template v-if="panelAcik">
      <button type="button" class="fixed inset-0 z-20 cursor-default" tabindex="-1" aria-label="Bildirimleri kapat" @click="panelAcik = false" />
      <div role="dialog" aria-label="Bildirimler" class="absolute right-2 top-full z-30 mt-1 w-[min(21rem,calc(100vw-1rem))] text-metin">
        <span class="absolute -top-1.5 right-[15px] h-4 w-4 rotate-45 border-l border-t border-cizgi bg-yuzey" aria-hidden="true" />
        <div class="relative overflow-hidden rounded-2xl border border-cizgi bg-yuzey shadow-xl">
          <div class="flex min-h-12 items-center justify-between gap-2 border-b border-cizgi px-4">
            <p class="font-semibold">Bildirimler</p>
            <button v-if="okunmamisSayisi" type="button" class="min-h-11 text-xs font-medium text-ana" @click="hepsi">Tümünü okundu yap</button>
          </div>
          <div class="max-h-[min(26rem,calc(100dvh-11rem))] overflow-y-auto overscroll-contain">
            <p v-if="hata" class="px-4 py-3 text-sm text-hata" role="alert">{{ hata }}</p>
            <section v-for="g in gruplar" :key="g.ad" :aria-label="g.ad">
              <p class="bg-zemin px-4 py-1.5 text-xs font-semibold text-soluk">{{ g.ad }}</p>
              <ul class="divide-y divide-cizgi">
                <li v-for="b in g.liste" :key="b.id" :class="!b.okundu && 'bg-ana-acik/50'">
                  <button type="button" class="flex w-full items-start gap-3 px-4 py-3 text-left active:bg-zemin" :aria-expanded="acikId === b.id" @click="dokun(b)">
                    <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ana-acik text-ana"><Ikon :ad="b.ikon" :boyut="19" /></span>
                    <span class="min-w-0 flex-1">
                      <span class="flex items-baseline justify-between gap-2">
                        <span class="truncate text-sm" :class="b.okundu ? 'font-medium' : 'font-bold'">{{ b.baslik }}</span>
                        <span class="shrink-0 text-[11px] text-soluk">{{ b.zaman.slice(0, 10) === bugun ? b.zaman.slice(11, 16) : gunYaz(b.zaman) }}</span>
                      </span>
                      <span class="mt-0.5 block break-words text-xs text-soluk" :class="acikId !== b.id && 'line-clamp-2'">{{ b.mesaj }}</span>
                    </span>
                    <span v-if="!b.okundu" class="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-ana"><span class="sr-only">Okunmadı</span></span>
                  </button>
                  <div v-if="acikId === b.id" class="px-4 pb-3 pl-16 text-xs">
                    <dl class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                      <template v-if="b.doz">
                        <template v-if="b.doz.kisi"><dt class="text-soluk">Kim içecek</dt><dd class="font-medium">{{ b.doz.kisi }}</dd></template>
                        <dt class="text-soluk">İlaç</dt><dd class="break-words font-medium">{{ b.doz.ilac }}</dd>
                        <dt class="text-soluk">İlaç saati</dt><dd class="font-medium">{{ zamanYaz(b.doz.zaman) }}</dd>
                        <template v-if="b.doz.doz"><dt class="text-soluk">Doz</dt><dd>{{ b.doz.doz }}</dd></template>
                        <template v-if="b.doz.zaman.slice(0, 10) === bugun"><dt class="text-soluk">Durum</dt><dd><Rozet :durum="b.doz.durum" /></dd></template>
                      </template>
                      <template v-if="b.tur !== 'SAAT'"><dt class="text-soluk">Geldiği an</dt><dd>{{ zamanYaz(b.zaman) }}</dd></template>
                    </dl>
                    <button v-if="b.doz && ['BEKLIYOR', 'KACIRILDI'].includes(b.doz.durum) && !b.doz.kisi" type="button" class="mt-2 min-h-11 w-full rounded-xl bg-ana text-sm font-semibold text-white" @click="aldim(b)">Aldım</button>
                    <RouterLink v-if="hedef(b)" :to="{ path: hedef(b)[0].split('?')[0], query: { sekme: hedef(b)[0].split('sekme=')[1], b: b.id } }" class="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-ana" @click="panelAcik = false">{{ hedef(b)[1] }} →</RouterLink>
                  </div>
                </li>
              </ul>
            </section>
            <p v-if="!gruplar.length && !hata" class="px-4 py-8 text-center text-sm text-soluk">{{ yukleniyor ? 'Yükleniyor…' : 'Henüz bildirimin yok.' }}</p>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
