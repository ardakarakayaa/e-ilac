// Grafik ve rapor sayılarından kısa, veriye dayalı yorum üretir.
// Tıbbi teşhis veya doz önerisi içermez.

const UYARI = 'Bu yorum ekrandaki kayıtlara dayanır; tıbbi tavsiye değildir. Karar için doktorunuza danışın.'

const yuzdeYazi = (n) => (n == null ? 'yok' : `%${n}`)

export function raporAnalizi({ kpi, gunler, ilacBazli, asi, ornekMi }) {
  const cumle = []
  const destek = []
  if (ornekMi) cumle.push('Şu an örnek veri gösteriliyor; giriş yaptıktan sonra yorum kendi kayıtlarınıza göre güncellenir.')

  if (kpi?.uyum != null) {
    destek.push(`Son 14 günde ilaç uyumu: ${yuzdeYazi(kpi.uyum)}`)
    if (kpi.uyum >= 90) cumle.push(`İlaç uyumu yüksek seyrediyor (${yuzdeYazi(kpi.uyum)}).`)
    else if (kpi.uyum >= 70) cumle.push(`İlaç uyumu orta düzeyde (${yuzdeYazi(kpi.uyum)}); kaçırılan veya geç alınan dozlar oranı aşağı çekiyor.`)
    else cumle.push(`İlaç uyumu düşük görünüyor (${yuzdeYazi(kpi.uyum)}).`)
  } else {
    cumle.push('Bu dönemde sonuçlanmış doz kaydı olmadığı için uyum oranı hesaplanamadı.')
  }

  if (kpi?.kacirilan != null) {
    destek.push(`Kaçırılan doz: ${kpi.kacirilan}`)
    if (kpi.kacirilan > 0) cumle.push(`${kpi.kacirilan} doz kaçırılmış.`)
  }

  const enZayif = ilacBazli?.[0]
  if (enZayif) {
    destek.push(`En düşük uyum: ${enZayif.ad} ${yuzdeYazi(enZayif.oran)} (${enZayif.alinan}/${enZayif.toplam} doz)`)
    if (enZayif.oran < 90) cumle.push(`${enZayif.ad} diğer ilaçlara göre daha düşük uyum gösteriyor.`)
  }

  const kaciranGunler = (gunler ?? []).filter((g) => g.KACIRILDI > 0)
  if (kaciranGunler.length) {
    destek.push(`Kaçırılan doz görülen gün sayısı: ${kaciranGunler.length} / ${gunler.length}`)
  }

  if (kpi?.gecikenAsi) {
    destek.push(`Geciken aşı: ${kpi.gecikenAsi}`)
    cumle.push(`${kpi.gecikenAsi} aşı gecikmiş görünüyor.`)
  } else if (kpi?.asi != null) {
    destek.push(`Aşı tamamlanma: ${yuzdeYazi(kpi.asi)}`)
  }

  if (asi?.tur === 'COCUK' && asi.ozet) {
    destek.push(`Aşı özeti: yapıldı ${asi.ozet.yapildi ?? 0}, geciken ${asi.ozet.geciken ?? 0}, yaklaşan ${asi.ozet.yaklasan ?? 0}`)
  }

  if (kpi?.randevu != null) destek.push(`Yaklaşan randevu: ${kpi.randevu}`)

  const uyumSeviye = kpi?.uyum == null ? 'notr' : kpi.uyum >= 90 ? 'iyi' : kpi.uyum >= 70 ? 'dikkat' : 'kritik'
  const durumlar = [
    { etiket: 'İlaç uyumu', deger: kpi?.uyum == null ? 'Kayıt yok' : yuzdeYazi(kpi.uyum), seviye: uyumSeviye },
    { etiket: 'Kaçırılan doz', deger: String(kpi?.kacirilan ?? 0), seviye: (kpi?.kacirilan ?? 0) > 0 ? 'kritik' : 'iyi' },
    { etiket: 'Aşı', deger: kpi?.gecikenAsi ? `${kpi.gecikenAsi} gecikti` : (kpi?.asi == null ? 'Kayıt yok' : yuzdeYazi(kpi.asi)), seviye: kpi?.gecikenAsi ? 'kritik' : 'iyi' },
    { etiket: 'Randevu', deger: String(kpi?.randevu ?? 0), seviye: 'notr' },
  ]

  return {
    yorum: cumle.join(' '),
    destek,
    durumlar,
    raporHazir: kpi?.uyum != null || (gunler ?? []).length > 0,
    uyari: UYARI,
  }
}

export function olcumAnalizi(vital) {
  const turler = vital?.turler ?? []
  if (!turler.length) {
    return {
      yorum: 'Son 30 günde grafiklenecek ölçüm yok. Kayıt eklendikçe ortalama, aralık ve kritik sayılar burada özetlenir.',
      destek: [],
      durumlar: [{ etiket: 'Ölçüm', deger: 'Kayıt yok', seviye: 'notr' }],
      raporHazir: false,
      uyari: UYARI,
    }
  }

  const cumle = [`Son ${vital.gun ?? 30} günde ${turler.length} ölçüm türü izleniyor.`]
  const destek = []
  const kritikler = []

  for (const t of turler) {
    destek.push(`${t.ad}: ${t.olcumSayisi} ölçüm, ortalama ${t.ortalama} ${t.birim}, aralık ${t.enDusuk}–${t.enYuksek} ${t.birim}, son ${t.sonDeger} ${t.birim} (${t.sonDurum})`)
    if (t.kritikSayisi > 0) {
      kritikler.push(`${t.ad} (${t.kritikSayisi} kritik)`)
    }
    if (t.degisim != null && t.degisim !== 0) {
      const yon = t.degisim > 0 ? 'yükselmiş' : 'düşmüş'
      destek.push(`${t.ad} son değişim: ${t.degisim > 0 ? '+' : ''}${t.degisim} ${t.birim}, bir önceki ölçüme göre ${yon}`)
    }
  }

  if (kritikler.length) {
    cumle.push(`Kritik aralık dışında ölçüm görülen türler: ${kritikler.join(', ')}.`)
  } else {
    cumle.push('Kayıtlı türlerde kritik ölçüm sayısı sıfır.')
  }

  const sonAnormal = turler.filter((t) => t.sonDurum && t.sonDurum !== 'NORMAL')
  if (sonAnormal.length) {
    cumle.push(`Son ölçümü normal aralık dışında olanlar: ${sonAnormal.map((t) => `${t.ad} ${t.sonDeger} ${t.birim}`).join(', ')}.`)
  }

  const durumlar = turler.map((t) => ({
    etiket: t.ad,
    deger: t.kritikSayisi > 0
      ? `${t.sonDeger} ${t.birim} · ${t.kritikSayisi} kritik`
      : `${t.sonDeger} ${t.birim} · ${t.sonDurum}`,
    seviye: t.kritikSayisi > 0 || (t.sonDurum && t.sonDurum !== 'NORMAL') ? 'kritik' : 'iyi',
  }))

  return { yorum: cumle.join(' '), destek, durumlar, raporHazir: true, uyari: UYARI }
}

export function raporluIlacAnalizi(rapor) {
  const ozet = rapor?.ozet
  const raporlar = rapor?.raporlar ?? []
  if (!ozet || !raporlar.length) {
    return {
      yorum: 'Raporlu ilaç kaydı yok. Reçete ve stok bilgisi geldikçe bitiş, kontrol ve kalan adet burada özetlenir.',
      destek: [],
      durumlar: [{ etiket: 'Rapor', deger: 'Kayıt yok', seviye: 'notr' }],
      raporHazir: false,
      uyari: UYARI,
    }
  }

  const cumle = [`${ozet.raporSayisi} raporlu reçete izleniyor.`]
  const destek = [
    `Rapor sayısı: ${ozet.raporSayisi}`,
    `Stok uyarısı: ${ozet.stokUyarisi ?? 0}`,
    `Yenileme gereken: ${ozet.yenilemeGereken ?? 0}`,
    `Kontrolü yaklaşan veya geçen: ${ozet.kontrolYaklasanVeyaGecen ?? 0}`,
  ]

  if (ozet.stokUyarisi) cumle.push(`${ozet.stokUyarisi} reçetede stok uyarısı var.`)
  if (ozet.yenilemeGereken) cumle.push(`${ozet.yenilemeGereken} raporun yenilenmesi gerekiyor.`)
  if (ozet.kontrolYaklasanVeyaGecen) cumle.push(`${ozet.kontrolYaklasanVeyaGecen} kontrol tarihi yaklaşıyor veya geçmiş.`)
  if (!ozet.stokUyarisi && !ozet.yenilemeGereken && !ozet.kontrolYaklasanVeyaGecen) {
    cumle.push('Rapor, kontrol ve stok özetinde açık uyarı görünmüyor.')
  }

  for (const r of raporlar) {
    const ilaclar = (r.ilaclar ?? []).map((i) => `${i.ilacAd} kalan ${i.kalanAdet}`).join(', ')
    destek.push(`${r.receteNo || `Reçete ${r.receteId}`}: bitiş ${r.raporBitis}, ${ilaclar || 'ilaç yok'}`)
  }

  const durumlar = [
    { etiket: 'Rapor', deger: String(ozet.raporSayisi), seviye: 'notr' },
    { etiket: 'Stok uyarısı', deger: String(ozet.stokUyarisi ?? 0), seviye: ozet.stokUyarisi ? 'kritik' : 'iyi' },
    { etiket: 'Yenileme', deger: String(ozet.yenilemeGereken ?? 0), seviye: ozet.yenilemeGereken ? 'dikkat' : 'iyi' },
    { etiket: 'Kontrol', deger: String(ozet.kontrolYaklasanVeyaGecen ?? 0), seviye: ozet.kontrolYaklasanVeyaGecen ? 'dikkat' : 'iyi' },
  ]

  return { yorum: cumle.join(' '), destek, durumlar, raporHazir: true, uyari: UYARI }
}
