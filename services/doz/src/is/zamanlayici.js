// Periyodik iş zamanlayıcısı (doz: hatırlatma + tekrarlayan uyarı turu; takip: rapor/kontrol bildirimleri).
// Turlar üst üste binmez (bir tur sürerken gelen tik atlanır). Veritabanı yoksa hata loglanır, zamanlayıcı durmaz.
// Aynı anda birden fazla servis örneği çalışsa bile SQL tarafı (sp_getapplock + tekrar kontrolü) çift bildirimi önler.
export function zamanlayiciOlustur({ tur, aralikMs, log = () => {} }) {
  let zamanlayici = null
  let calisiyor = false

  async function tik() {
    if (calisiyor) {
      log('warn', { olay: 'zamanlayici-tur-atlandi', neden: 'onceki tur suruyor' })
      return null
    }
    calisiyor = true
    const baslangic = Date.now()
    try {
      const sonuc = await tur()
      if (sonuc && Object.values(sonuc).some((v) => typeof v === 'number' && v > 0)) {
        log('info', { olay: 'zamanlayici-tur', ...sonuc, sureMs: Date.now() - baslangic })
      }
      return sonuc
    } catch (e) {
      log('error', { olay: 'zamanlayici-hata', hata: e?.message })
      return null
    } finally {
      calisiyor = false
    }
  }

  return {
    tik,
    baslat() {
      if (zamanlayici || !aralikMs) return false
      zamanlayici = setInterval(tik, aralikMs)
      zamanlayici.unref?.()
      setTimeout(tik, 0).unref?.()
      return true
    },
    durdur() {
      if (zamanlayici) clearInterval(zamanlayici)
      zamanlayici = null
    },
    get aktifMi() {
      return zamanlayici !== null
    },
  }
}
