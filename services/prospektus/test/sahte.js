export const PAROL = {
  IlacId: 1,
  Ad: 'Parol 500 mg',
  Barkod: '8699540090019',
  EtkenMadde: 'paracetamol',
  Endikasyon: 'Hafif ve orta şiddetli ağrı',
  KullanimSekli: 'Günde 3 kez',
  AclikTokluk: 'FARKETMEZ',
  YanEtkiler: 'Nadiren döküntü',
  Uyarilar: 'Karaciğer yetmezliğinde dikkat',
  Kaynak: 'TITCK',
}

export function sahteOrtam({ ilac = PAROL, saglikHata = false, sohbetHata = null } = {}) {
  const kayitlar = []
  const sql = { Int: 'Int', VarChar: () => 'VarChar', NVarChar: Object.assign(() => 'NVarChar', { MAX: 'MAX' }) }
  async function sorgu(metin, parametreler = {}) {
    if (saglikHata && /SELECT 1/.test(metin)) {
      const hata = new Error('Veritabanına bağlanılamadı.')
      hata.kod = 'VERITABANI_YOK'
      throw hata
    }
    if (sohbetHata) throw sohbetHata
    if (/INSERT INTO dbo.AsistanMesaj/.test(metin)) {
      kayitlar.push(parametreler)
      return []
    }
    if (/FROM dbo.Ilac/.test(metin)) {
      const id = parametreler.ilacId?.[1]
      const barkod = parametreler.barkod?.[1]
      if (ilac && ((id > 0 && id === ilac.IlacId) || (barkod && barkod === ilac.Barkod))) return [ilac]
      return []
    }
    return [{ tamam: 1 }]
  }
  return { sql, sorgu, kayitlar }
}
