// Test yardımcısı: sunucuyu rastgele portta başlatır; iste() gateway'in kimlik başlıklarını taklit eder.
export function baslat(sunucuOlustur, depo, ek = {}) {
  const loglar = []
  const { sunucu } = sunucuOlustur({ depo, ...ek, log: (seviye, alanlar) => loglar.push({ seviye, ...alanlar }) })
  return new Promise((coz) => {
    sunucu.listen(0, '127.0.0.1', () => {
      const taban = `http://127.0.0.1:${sunucu.address().port}`
      // kullanici: [id, rol] -> gateway'in eklediği kimlik başlıkları
      const iste = async (metot, yol, { kullanici, govde, basliklar = {} } = {}) => {
        const h = { ...basliklar }
        if (kullanici) {
          h['X-Kullanici-Id'] = String(kullanici[0])
          h['X-Kullanici-Rol'] = kullanici[1]
        }
        if (govde !== undefined) h['Content-Type'] = 'application/json'
        const res = await fetch(taban + yol, {
          method: metot,
          headers: h,
          body: govde === undefined ? undefined : typeof govde === 'string' ? govde : JSON.stringify(govde),
        })
        const tip = res.headers.get('content-type') ?? ''
        const govdeYanit = tip.includes('json') ? await res.json() : await res.text()
        return { durum: res.status, govde: govdeYanit, basliklar: res.headers }
      }
      coz({ iste, loglar, taban, kapat: () => new Promise((k) => sunucu.close(k)) })
    })
  })
}
