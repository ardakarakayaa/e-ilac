import { kopruyuBekle, nativeKopru } from './mobil'

const IL_ESLE = {
  istanbul: 'İstanbul', izmir: 'İzmir', ankara: 'Ankara', manisa: 'Manisa', bursa: 'Bursa',
  antalya: 'Antalya', adana: 'Adana', konya: 'Konya', gaziantep: 'Gaziantep', kocaeli: 'Kocaeli',
}

function ilDuzelt(ham) {
  if (!ham) return ''
  const t = String(ham).replace(/\s*(ili|province|il)$/i, '').trim()
  return IL_ESLE[t.toLocaleLowerCase('tr')] || t
}

function ilceDuzelt(ham) {
  return String(ham || '').replace(/\s*(ilçesi|ilcesi|district)$/i, '').trim()
}

function yonetimAdi(liste, seviye) {
  return String((liste || []).find((a) => a.adminLevel === seviye)?.name || '').trim()
}

function ilceAdi(yanit, il) {
  const idari = yanit.localityInfo?.administrative || []
  // Türkiye'de adminLevel 6 ilçedir; locality çoğu zaman mahalle adıdır.
  const ilce = ilceDuzelt(
    yonetimAdi(idari, 6)
      || String(idari.find((a) => /ilçesi/i.test(a.description || ''))?.name || '').trim(),
  )
  if (ilce && ilce !== il) return ilce
  const sehir = ilceDuzelt(yanit.city)
  return sehir && sehir !== il ? sehir : ''
}

function tarayiciKonumIste() {
  return new Promise((resolve) => {
    if (!window.isSecureContext) {
      resolve({ hata: 'Konum için güvenli bağlantı gerekir.' })
      return
    }
    if (!navigator.geolocation) {
      resolve({ hata: 'Bu cihaz konum vermiyor.' })
      return
    }
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ enlem: p.coords.latitude, boylam: p.coords.longitude }),
      (e) => resolve({
        hata: e.code === 1 ? 'Konum izni verilmedi.' : 'Konum alınamadı.',
      }),
      // İzin penceresi kullanıcının yanıtını bekler; süre kısa olursa izin sorulmadan düşer.
      { enableHighAccuracy: true, timeout: 25000, maximumAge: 60000 },
    )
  })
}

function nativeKonumIste(kopru) {
  return new Promise((resolve) => {
    const istekId = `k${Date.now()}`
    let bitti = false
    // Native tarafta izin diyaloğu ve GPS birlikte 14 sn sürebilir; JS daha uzun bekler.
    const zaman = setTimeout(() => bitir({ hata: 'Konum alınamadı.' }), 45000)
    function bitir(sonuc) {
      if (bitti) return
      bitti = true
      clearTimeout(zaman)
      if (window.__eilacKonumSonuc === sarici) delete window.__eilacKonumSonuc
      resolve(sonuc)
    }
    function sarici(gelenId, ham) {
      if (String(gelenId) !== istekId) return
      try {
        const j = typeof ham === 'string' ? JSON.parse(ham) : ham
        if (j?.hata) bitir({ hata: j.hata })
        else if (Number.isFinite(j?.enlem) && Number.isFinite(j?.boylam)) bitir({ enlem: j.enlem, boylam: j.boylam })
        else bitir({ hata: 'Konum alınamadı.' })
      } catch {
        bitir({ hata: 'Konum alınamadı.' })
      }
    }
    window.__eilacKonumSonuc = sarici
    try {
      kopru.konumIste(istekId)
    } catch {
      tarayiciKonumIste().then(bitir)
    }
  })
}

export async function konumIzniVarMi() {
  const kopru = nativeKopru() || await kopruyuBekle()
  if (kopru?.konumIzniVar) {
    try { return Boolean(kopru.konumIzniVar()) } catch { return false }
  }
  try {
    const durum = await navigator.permissions?.query({ name: 'geolocation' })
    return durum?.state === 'granted'
  } catch {
    return false
  }
}

export async function konumIste() {
  const kopru = nativeKopru() || await kopruyuBekle()
  if (kopru?.konumIste) return nativeKonumIste(kopru)
  return tarayiciKonumIste()
}

export async function ildenKonum(enlem, boylam) {
  const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(enlem)}&longitude=${encodeURIComponent(boylam)}&localityLanguage=tr`
  const yanit = await fetch(url)
  if (!yanit.ok) throw new Error('İl çözülemedi')
  const j = await yanit.json()
  const idari = j.localityInfo?.administrative || []
  const il = ilDuzelt(yonetimAdi(idari, 4) || j.principalSubdivision || j.city || '')
  return { il, ilce: ilceAdi(j, il) }
}
