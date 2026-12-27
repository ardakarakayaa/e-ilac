// Kutudaki miktar, TİTCK ilaç adından okunur ("... 20 FILM TABLET", "... TABLET (10 ADET)", "... 100 ML").
// Emin olunamazsa null döner; kullanıcı kutudan bakıp kendisi yazar.
const TANE = '(?:TABLET[Iİ]?|TB|KAPSUL|KAPSÜL|KAP|DRAJE|PASTIL|PASTİL)'
export function kutuMiktari(ad, form) {
  const m = String(ad ?? '').toUpperCase()
  let bulunan = []
  if (form === 'TABLET' || form === 'KAPSUL') {
    const carpim = m.match(/(?<![\d.,/])(\d{1,2})\s*X\s*(\d{1,3})(?![\d.,]|\s*(?:MG|MCG|G|ML|IU)\b)/)
    if (carpim) return Number(carpim[1]) * Number(carpim[2])
    bulunan = [...m.matchAll(/(?<![\d.,/])(\d{1,4})\s*ADET/g)].map((x) => Number(x[1]))
    if (!bulunan.length) {
      const r = new RegExp(`(?<![\\d.,/%])(\\d{1,4})(?![\\d.,/%])\\s*(?!(?:MG|MCG|MIKROGRAM|GR?|ML|IU|I\\.U|U|MEQ|MIU|KCAL)\\b)(?:[^\\d\\s(]+\\s+){0,5}?(?:YUM\\.(?:JEL\\.)?)?${TANE}(?![A-ZÇĞİÖŞÜ])`, 'g')
      bulunan = [...m.matchAll(r)].map((x) => Number(x[1]))
    }
  } else if (form === 'SURUP') {
    bulunan = [...m.matchAll(/(?<![\d.,/])(?<!\/\s)(\d{2,4})\s*ML\b/g)].map((x) => Number(x[1]))
  }
  const tek = [...new Set(bulunan)]
  return tek.length === 1 && tek[0] > 0 && tek[0] <= 1000 ? tek[0] : null
}
