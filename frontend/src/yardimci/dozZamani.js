// Doz zamanı hesapları (yalnız ekranda gösterim için; plan ve durum sunucudadır).
const iki = (n) => String(n).padStart(2, '0')
export const gunAnahtari = (d) => `${d.getFullYear()}-${iki(d.getMonth() + 1)}-${iki(d.getDate())}`
export const gunEkle = (anahtar, n) => {
  const [y, a, g] = anahtar.split('-').map(Number)
  return gunAnahtari(new Date(y, a - 1, g + n))
}
export const saatYaz = (t) => String(t ?? '').slice(11, 16)

// Bir günün dozları, ilaçların saatlerinden: ilacın başlangıç-bitiş aralığı dışındaki günler atlanır.
export function gundekiDozlar(ilaclar, gun) {
  return (ilaclar ?? [])
    .filter((i) => i.baslangicTarihi <= gun && gun <= i.bitisTarihi)
    .flatMap((i) => (i.saatler ?? []).map((s) => ({
      dozId: `plan-${i.receteKalemId}-${gun}-${s}`, plan: true, ilacAd: i.ilacAd, dozMetni: i.dozMetni,
      planlananZaman: `${gun}T${s}:00`, durum: 'PLANLANDI',
    })))
    .sort((a, b) => a.planlananZaman.localeCompare(b.planlananZaman))
}

// Sıradaki doz(lar): önce bugün bekleyenler, yoksa sonraki günlerin ilk saati. Aynı saattekiler birlikte döner.
export function siradakiDozlar(bugunku, ilaclar, simdi) {
  const bekleyen = (bugunku ?? []).filter((d) => d.durum === 'BEKLIYOR')
    .sort((a, b) => a.planlananZaman.localeCompare(b.planlananZaman))
  const gelen = bekleyen.filter((d) => new Date(d.planlananZaman) <= simdi)
  if (gelen.length) return gelen
  let liste = bekleyen
  for (let n = 1; !liste.length && n <= 366; n++) {
    const gun = gunEkle(gunAnahtari(simdi), n)
    if (!(ilaclar ?? []).some((i) => i.bitisTarihi >= gun)) break
    liste = gundekiDozlar(ilaclar, gun)
  }
  return liste.filter((d) => d.planlananZaman === liste[0].planlananZaman)
}
