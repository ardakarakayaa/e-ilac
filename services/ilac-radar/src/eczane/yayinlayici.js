// Eczane servisinin kayit defterine kendini yayinlamasi ve canlilik bildirmesi (Yayinla adimi).
// Kayit defterine ulasilamazsa servis calismaya devam eder; sonraki turda yeniden yayinlar.
// Kayit defteri yeniden baslayip kaydi unutursa (404) servis kendini yeniden yayinlar.
export function yayinlayiciOlustur({ kayitUrl, kayit, aralikMs, log, fetchFn = fetch, zamanAsimiMs = 2000 }) {
  let yayinlandi = false
  let zamanlayici = null
  let sonHataMesaji = null

  async function gonder(yol, govde) {
    return fetchFn(new URL(yol, kayitUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(govde),
      signal: AbortSignal.timeout(zamanAsimiMs),
    })
  }

  async function yayinla() {
    const yanit = await gonder('/yayinla', kayit)
    if (!yanit.ok) throw new Error(`Kayit defteri yayinlamayi reddetti (HTTP ${yanit.status}).`)
    if (!yayinlandi) log('info', { olay: 'yayinlandi', eczaneKodu: kayit.eczaneKodu, adres: kayit.adres })
    yayinlandi = true
  }

  // Bir tur: yayinlanmadiysa yayinla, yayinlandiysa canlilik bildir.
  async function tur() {
    try {
      if (!yayinlandi) {
        await yayinla()
      } else {
        const yanit = await gonder('/canlilik', { eczaneKodu: kayit.eczaneKodu })
        if (yanit.status === 404) {
          yayinlandi = false
          await yayinla()
        } else if (!yanit.ok) {
          throw new Error(`Canlilik bildirimi reddedildi (HTTP ${yanit.status}).`)
        }
      }
      sonHataMesaji = null
    } catch (e) {
      yayinlandi = false
      const mesaj = e?.message ?? String(e)
      if (mesaj !== sonHataMesaji) log('warn', { olay: 'kayit_defterine_ulasilamadi', eczaneKodu: kayit.eczaneKodu, hata: mesaj }) // ayni hata tekrar tekrar loglanmaz
      sonHataMesaji = mesaj
    }
  }

  return {
    tur,
    baslat() {
      tur()
      zamanlayici = setInterval(tur, aralikMs)
      zamanlayici.unref()
    },
    // Kapanista kaydi hemen dusurmeyi dener; basarisizsa sure dolumu kaydi zaten dusurur.
    async durdur() {
      clearInterval(zamanlayici)
      try {
        await gonder('/kaldir', { eczaneKodu: kayit.eczaneKodu })
      } catch {
        /* kayit defteri kapaliysa yapilacak bir sey yok */
      }
    },
  }
}
