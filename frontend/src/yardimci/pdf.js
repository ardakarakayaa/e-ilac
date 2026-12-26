// Tarayıcıda canvas üzerine rapor çizer ve JPEG sayfalarını PDF olarak indirir.
// Sistem yazı tipi kullanıldığı için Türkçe karakterler doğru görünür.

const SAYFA_G = 1240
const SAYFA_Y = 1754
const KENAR = 72
const ICERIK_G = SAYFA_G - KENAR * 2
const ALT = 56

function yeniTuval() {
  const c = document.createElement('canvas')
  c.width = SAYFA_G
  c.height = SAYFA_Y
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, SAYFA_G, SAYFA_Y)
  ctx.textBaseline = 'top'
  return { c, ctx, y: KENAR }
}

function kelimeParcala(ctx, kelime, genislik) {
  if (ctx.measureText(kelime).width <= genislik) return [kelime]
  const parcalar = []
  let parca = ''
  for (const ch of kelime) {
    if (ctx.measureText(parca + ch).width <= genislik) parca += ch
    else {
      if (parca) parcalar.push(parca)
      parca = ch
    }
  }
  if (parca) parcalar.push(parca)
  return parcalar
}

function satirKir(ctx, metin, genislik) {
  const kelimeler = String(metin ?? '').split(/\s+/).filter(Boolean)
  const satirlar = []
  let satir = ''
  for (const kelime of kelimeler) {
    for (const parca of kelimeParcala(ctx, kelime, genislik)) {
      const deneme = satir ? `${satir} ${parca}` : parca
      if (ctx.measureText(deneme).width <= genislik) satir = deneme
      else {
        if (satir) satirlar.push(satir)
        satir = parca
      }
    }
  }
  if (satir) satirlar.push(satir)
  return satirlar.length ? satirlar : ['']
}

function jpegBaytlari(dataUrl) {
  const b64 = dataUrl.split(',')[1]
  const ikili = atob(b64)
  const bayt = new Uint8Array(ikili.length)
  for (let i = 0; i < ikili.length; i++) bayt[i] = ikili.charCodeAt(i)
  return bayt
}

function birlestir(parcalar) {
  const toplam = parcalar.reduce((t, p) => t + p.length, 0)
  const cikti = new Uint8Array(toplam)
  let yer = 0
  for (const p of parcalar) {
    cikti.set(p, yer)
    yer += p.length
  }
  return cikti
}

function pdfOlustur(sayfalar) {
  const kodla = new TextEncoder()
  const parcalar = []
  const ofsetler = [0]
  let uzunluk = 0
  const yaz = (veri) => {
    const bayt = typeof veri === 'string' ? kodla.encode(veri) : veri
    parcalar.push(bayt)
    uzunluk += bayt.length
  }
  const nesneBasla = () => {
    ofsetler.push(uzunluk)
  }

  yaz('%PDF-1.4\n')
  nesneBasla()
  yaz('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n')

  const sayfaNesneleri = sayfalar.map((_, i) => 3 + i * 3)
  nesneBasla()
  yaz(`2 0 obj\n<< /Type /Pages /Kids [${sayfaNesneleri.map((n) => `${n} 0 R`).join(' ')}] /Count ${sayfalar.length} >>\nendobj\n`)

  sayfalar.forEach((s, i) => {
    const sayfaNo = 3 + i * 3
    const icerikNo = sayfaNo + 1
    const resimNo = sayfaNo + 2
    const icerik = `q\n595.28 0 0 841.89 0 0 cm\n/Im0 Do\nQ\n`
    nesneBasla()
    yaz(`${sayfaNo} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Contents ${icerikNo} 0 R /Resources << /XObject << /Im0 ${resimNo} 0 R >> >> >>\nendobj\n`)
    nesneBasla()
    yaz(`${icerikNo} 0 obj\n<< /Length ${icerik.length} >>\nstream\n${icerik}endstream\nendobj\n`)
    nesneBasla()
    yaz(`${resimNo} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${s.genislik} /Height ${s.yukseklik} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${s.bayt.length} >>\nstream\n`)
    yaz(s.bayt)
    yaz('\nendstream\nendobj\n')
  })

  const xrefYeri = uzunluk
  const nesneSayisi = 2 + sayfalar.length * 3
  let xref = `xref\n0 ${nesneSayisi + 1}\n0000000000 65535 f \n`
  for (let i = 1; i <= nesneSayisi; i++) xref += `${String(ofsetler[i]).padStart(10, '0')} 00000 n \n`
  yaz(xref)
  yaz(`trailer\n<< /Size ${nesneSayisi + 1} /Root 1 0 R >>\nstartxref\n${xrefYeri}\n%%EOF`)
  return new Blob([birlestir(parcalar)], { type: 'application/pdf' })
}

function logoYukle() {
  return new Promise((coz) => {
    const img = new Image()
    img.onload = () => coz(img)
    img.onerror = () => coz(null)
    img.src = '/logo.png'
  })
}

class Belge {
  constructor(logo = null) {
    this.logo = logo
    this.sayfalar = []
    this.yeniSayfa()
  }

  markaCiz(boyut = 36) {
    const { ctx } = this.sayfa
    let x = KENAR
    if (this.logo) {
      ctx.drawImage(this.logo, KENAR, this.sayfa.y, boyut, boyut)
      x = KENAR + boyut + 12
    }
    ctx.fillStyle = '#c41e3a'
    ctx.font = `600 ${Math.max(18, Math.round(boyut * 0.5))}px "Segoe UI", system-ui, sans-serif`
    ctx.textBaseline = 'middle'
    ctx.fillText('e-İlaç', x, this.sayfa.y + boyut / 2)
    ctx.textBaseline = 'top'
    this.sayfa.y += boyut + 10
  }

  yeniSayfa() {
    this.sayfa = yeniTuval()
    this.sayfalar.push(this.sayfa)
    if (this.sayfalar.length > 1) this.markaCiz(28)
  }

  yerAc(yukseklik) {
    if (this.sayfa.y + yukseklik > SAYFA_Y - KENAR - ALT) this.yeniSayfa()
  }

  yazi(metin, { boyut = 22, renk = '#1f2937', kalin = false, ara = 10 } = {}) {
    const font = `${kalin ? '600' : '400'} ${boyut}px "Segoe UI", system-ui, sans-serif`
    this.sayfa.ctx.font = font
    const satirlar = satirKir(this.sayfa.ctx, metin, ICERIK_G)
    const satirYuk = Math.round(boyut * 1.35)
    const toplam = satirlar.length * satirYuk + ara
    // Sayfaya sığmayan uzun metin satır satır akar; aksi halde yeni sayfada üst yazıyla çakışır.
    if (this.sayfa.y + toplam > SAYFA_Y - KENAR - ALT && toplam > SAYFA_Y - KENAR * 2 - ALT) {
      for (const satir of satirlar) this.yazi(satir, { boyut, renk, kalin, ara: 4 })
      this.sayfa.y += Math.max(0, ara - 4)
      return
    }
    this.yerAc(toplam)
    const { ctx } = this.sayfa
    ctx.fillStyle = renk
    ctx.font = font
    ctx.textBaseline = 'top'
    for (const satir of satirlar) {
      ctx.fillText(satir, KENAR, this.sayfa.y)
      this.sayfa.y += satirYuk
    }
    this.sayfa.y += ara
  }

  cizgi() {
    this.yerAc(24)
    this.sayfa.ctx.strokeStyle = '#e5e7eb'
    this.sayfa.ctx.beginPath()
    this.sayfa.ctx.moveTo(KENAR, this.sayfa.y)
    this.sayfa.ctx.lineTo(SAYFA_G - KENAR, this.sayfa.y)
    this.sayfa.ctx.stroke()
    this.sayfa.y += 20
  }

  gostergeler(ogeler) {
    const sutun = 2
    const kutuG = (ICERIK_G - 16) / sutun
    const kutuY = 78
    for (let i = 0; i < ogeler.length; i += sutun) {
      this.yerAc(kutuY + 12)
      for (let s = 0; s < sutun; s++) {
        const o = ogeler[i + s]
        if (!o) continue
        const x = KENAR + s * (kutuG + 16)
        this.sayfa.ctx.fillStyle = '#f3f4f6'
        this.sayfa.ctx.fillRect(x, this.sayfa.y, kutuG, kutuY)
        this.sayfa.ctx.fillStyle = '#6b7280'
        this.sayfa.ctx.font = '400 18px "Segoe UI", system-ui, sans-serif'
        this.sayfa.ctx.fillText(o.etiket, x + 16, this.sayfa.y + 14)
        this.sayfa.ctx.fillStyle = '#1f2937'
        this.sayfa.ctx.font = '600 28px "Segoe UI", system-ui, sans-serif'
        this.sayfa.ctx.fillText(String(o.deger), x + 16, this.sayfa.y + 38)
      }
      this.sayfa.y += kutuY + 12
    }
    this.sayfa.y += 8
  }

  cubuklar(baslik, ogeler) {
    if (!ogeler?.length) return
    this.yazi(baslik, { boyut: 24, kalin: true, ara: 8 })
    const enFazla = Math.max(1, ...ogeler.map((o) => Number(o.deger) || 0))
    for (const o of ogeler) {
      this.sayfa.ctx.font = '400 20px "Segoe UI", system-ui, sans-serif'
      const etiketSatirlari = satirKir(this.sayfa.ctx, `${o.etiket}`, ICERIK_G)
      this.yerAc(etiketSatirlari.length * 24 + 28)
      this.sayfa.ctx.fillStyle = '#1f2937'
      this.sayfa.ctx.font = '400 20px "Segoe UI", system-ui, sans-serif'
      for (const satir of etiketSatirlari) {
        this.sayfa.ctx.fillText(satir, KENAR, this.sayfa.y)
        this.sayfa.y += 24
      }
      this.sayfa.ctx.fillStyle = '#e5e7eb'
      this.sayfa.ctx.fillRect(KENAR, this.sayfa.y, ICERIK_G, 14)
      this.sayfa.ctx.fillStyle = o.renk || '#c41e3a'
      this.sayfa.ctx.fillRect(KENAR, this.sayfa.y, Math.max(4, (Number(o.deger) / enFazla) * ICERIK_G), 14)
      this.sayfa.y += 26
    }
  }

  yiginCubuklar(baslik, gunler) {
    if (!gunler?.length) return
    this.yazi(baslik, { boyut: 24, kalin: true, ara: 8 })
    const yuk = 180
    this.yerAc(yuk + 36)
    const enFazla = Math.max(1, ...gunler.map((g) => g.parcalar.reduce((t, p) => t + p.deger, 0)))
    const bosluk = 8
    const cubukG = (ICERIK_G - bosluk * (gunler.length - 1)) / gunler.length
    gunler.forEach((g, i) => {
      const x = KENAR + i * (cubukG + bosluk)
      let y = this.sayfa.y + yuk
      for (const p of g.parcalar) {
        const h = (p.deger / enFazla) * yuk
        y -= h
        this.sayfa.ctx.fillStyle = p.renk
        this.sayfa.ctx.fillRect(x, y, cubukG, h)
      }
      this.sayfa.ctx.fillStyle = '#6b7280'
      this.sayfa.ctx.font = '400 14px "Segoe UI", system-ui, sans-serif'
      this.sayfa.ctx.fillText(g.etiket, x, this.sayfa.y + yuk + 8)
    })
    this.sayfa.y += yuk + 36
  }

  tablo(baslik, basliklar, satirlar) {
    if (!satirlar?.length) return
    this.yazi(baslik, { boyut: 24, kalin: true, ara: 8 })
    const sutunG = ICERIK_G / basliklar.length
    const satirCiz = (hucreler, kalin) => {
      this.sayfa.ctx.font = `${kalin ? '600' : '400'} 18px "Segoe UI", system-ui, sans-serif`
      const hucreSatirlari = hucreler.map((h) => satirKir(this.sayfa.ctx, String(h ?? ''), sutunG - 8))
      const satirYuk = Math.max(...hucreSatirlari.map((s) => s.length)) * 22
      this.yerAc(satirYuk + 10)
      this.sayfa.ctx.fillStyle = kalin ? '#6b7280' : '#1f2937'
      this.sayfa.ctx.font = `${kalin ? '600' : '400'} 18px "Segoe UI", system-ui, sans-serif`
      hucreSatirlari.forEach((satirlar, i) => {
        satirlar.forEach((satir, n) => this.sayfa.ctx.fillText(satir, KENAR + i * sutunG, this.sayfa.y + n * 22))
      })
      this.sayfa.y += satirYuk + 6
    }
    satirCiz(basliklar, true)
    for (const satir of satirlar) satirCiz(satir, false)
    this.sayfa.y += 10
  }

  bitir() {
    this.sayfalar.forEach((s, i) => {
      s.ctx.fillStyle = '#6b7280'
      s.ctx.font = '400 16px "Segoe UI", system-ui, sans-serif'
      s.ctx.fillText(`e-İlaç  ·  tıbbi tavsiye değildir  ·  ${i + 1}/${this.sayfalar.length}`, KENAR, SAYFA_Y - 40)
    })
    return this.sayfalar.map((s) => ({
      bayt: jpegBaytlari(s.c.toDataURL('image/jpeg', 0.9)),
      genislik: SAYFA_G,
      yukseklik: SAYFA_Y,
    }))
  }
}

export async function pdfKaydet({ dosyaAdi, baslik, altBaslik, analiz, bolumler = [] }) {
  const belge = new Belge(await logoYukle())
  belge.markaCiz(40)
  belge.yazi(baslik, { boyut: 34, kalin: true, ara: 6 })
  if (altBaslik) belge.yazi(altBaslik, { boyut: 20, renk: '#6b7280', ara: 12 })
  belge.cizgi()

  if (analiz) {
    belge.yazi('Kısa analiz', { boyut: 24, kalin: true, ara: 8 })
    if (analiz.durumlar?.length) {
      belge.gostergeler(analiz.durumlar.map((d) => ({ etiket: d.etiket, deger: d.deger })))
    }
    belge.yazi(analiz.yorum, { boyut: 20, ara: 10 })
    for (const d of analiz.destek ?? []) belge.yazi(`• ${d}`, { boyut: 18, renk: '#4b5563', ara: 4 })
    if (analiz.uyari) belge.yazi(analiz.uyari, { boyut: 16, renk: '#6b7280', ara: 12 })
    belge.cizgi()
  }

  for (const b of bolumler) {
    if (b.tur === 'gosterge') belge.gostergeler(b.ogeler)
    else if (b.tur === 'cubuk') belge.cubuklar(b.baslik, b.ogeler)
    else if (b.tur === 'yigin') belge.yiginCubuklar(b.baslik, b.gunler)
    else if (b.tur === 'tablo') belge.tablo(b.baslik, b.basliklar, b.satirlar)
    else if (b.tur === 'liste') {
      belge.yazi(b.baslik, { boyut: 24, kalin: true, ara: 8 })
      for (const s of b.satirlar ?? []) belge.yazi(`• ${s}`, { boyut: 18, ara: 4 })
    }
  }

  const blob = pdfOlustur(belge.bitir())
  const bag = document.createElement('a')
  bag.href = URL.createObjectURL(blob)
  bag.download = dosyaAdi
  bag.click()
  URL.revokeObjectURL(bag.href)
}

export function bugunDosya() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
