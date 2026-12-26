// OpenFDA etiketinden kaynak metin. Yerel prospektüs yoksa özet bu metinden üretilir; metin yoksa null.
const ZAMAN_ASIMI_MS = 8000
const LIMIT = 20

const TAKMA = {
  parasetamol: 'acetaminophen',
  paracetamol: 'acetaminophen',
  amoksisilin: 'amoxicillin',
  'asetilsalisilik asit': 'aspirin',
  'acetylsalicylic acid': 'aspirin',
  colecalciferol: 'cholecalciferol',
  adrenalin: 'epinephrine',
  adrenaline: 'epinephrine',
  noradrenalin: 'norepinephrine',
  noradrenaline: 'norepinephrine',
  salbutamol: 'albuterol',
  lignocaine: 'lidocaine',
  diklofenak: 'diclofenac',
}

const TUZ = /\b(hydrochloride|dihydrochloride|sodium|potassium|calcium|mesylate|maleate|tartrate|sulfate|sulphate|acetate|besylate|fumarate|succinate|hcl|hbr|monohydrate)\b/gi

export function etkenAdaylari(etkenMadde) {
  const ham = String(etkenMadde || '').trim()
  if (ham.length < 3) return []
  const kucuk = ham.toLocaleLowerCase('en-US')
  if (
    kucuk.includes('combination') ||
    kucuk.includes('combinations') ||
    kucuk.startsWith('other ') ||
    kucuk.startsWith('electrolyte') ||
    kucuk.startsWith('fat/carbohydrate') ||
    kucuk === 'carbohydrates' ||
    kucuk === 'combinations'
  ) {
    return []
  }
  const parcalar = ham.split(/\s*(?:\+|\/|,| ve | and )\s*/i).map((s) => s.trim()).filter((s) => s.length >= 3)
  const aday = new Set()
  for (const p of [ham, ...parcalar]) {
    const n = p.toLocaleLowerCase('en-US')
    aday.add(p)
    if (TAKMA[n]) aday.add(TAKMA[n])
  }
  return [...aday]
}

function cekirdek(ad) {
  return String(ad || '')
    .toLocaleLowerCase('en-US')
    .replace(TUZ, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function tekEtkenMi(generic) {
  const g = String(generic || '')
  return g && !/\band\b|,/i.test(g)
}

function formUygunMu(hit, form) {
  const f = String(form || '').toLocaleUpperCase('tr-TR')
  const oral = /TABLET|KAPS|SURUP|ŞURUP|SUSPANS|FİLM|FILM|DRAJE|SASE|ŞASE|TOZ|GRANUL|GRANÜL/.test(f)
  if (!oral) return true
  const metin = [
    hit?.indications_and_usage?.[0],
    ...(hit?.openfda?.route || []),
    ...(hit?.openfda?.dosage_form || []),
    hit?.openfda?.brand_name?.[0],
  ].filter(Boolean).join(' ').toLocaleLowerCase('en-US')
  return !/ophthalmic|eye drop|ocular|otic\b/.test(metin)
}

export function etiketSec(sonuclar, hedef, form) {
  const h = cekirdek(hedef)
  if (!h) return null
  const liste = Array.isArray(sonuclar) ? sonuclar : []
  const adaylar = liste.filter((hit) => {
    const adlar = hit?.openfda?.generic_name || []
    return formUygunMu(hit, form) && adlar.some((ad) => tekEtkenMi(ad) && (cekirdek(ad) === h || cekirdek(ad).startsWith(`${h} `)))
  })
  adaylar.sort((a, b) => {
    const pa = (a.openfda?.generic_name || []).some((ad) => cekirdek(ad) === h && !/sodium|potassium/i.test(ad)) ? 1 : 0
    const pb = (b.openfda?.generic_name || []).some((ad) => cekirdek(ad) === h && !/sodium|potassium/i.test(ad)) ? 1 : 0
    return pb - pa
  })
  return adaylar[0] ?? null
}

function kaynakYap(hit) {
  const indications = hit.indications_and_usage?.[0] || ''
  const dosage = hit.dosage_and_administration?.[0] || ''
  const uyarilar = hit.warnings?.[0] || hit.boxed_warning?.[0] || ''
  const yanEtki = hit.adverse_reactions?.[0] || ''
  const metin = [
    indications ? `Indications and usage: ${indications}` : null,
    dosage ? `Dosage and administration: ${dosage}` : null,
    uyarilar ? `Warnings: ${uyarilar}` : null,
    yanEtki ? `Adverse reactions: ${yanEtki}` : null,
  ].filter(Boolean).join('\n')
  if (metin.length < 40) return null
  return {
    metin: metin.slice(0, 60000),
    indications: indications.slice(0, 700) || null,
    dosage: dosage.slice(0, 700) || null,
    url: 'https://open.fda.gov/apis/drug/label/',
  }
}

async function etiketAra(aday, form, fetchFn, signal) {
  const url = `https://api.fda.gov/drug/label.json?search=${encodeURIComponent(`openfda.generic_name:"${aday}"`)}&limit=${LIMIT}`
  const yanit = await fetchFn(url, { signal })
  if (!yanit.ok) return null
  const veri = await yanit.json()
  const hit = etiketSec(veri.results, aday, form)
  return hit ? kaynakYap(hit) : null
}

export async function openFdaKaynak(girdi, fetchFn = fetch) {
  const etkenMadde = typeof girdi === 'string' ? girdi : girdi?.etkenMadde
  const form = typeof girdi === 'object' && girdi ? girdi.form : undefined
  const adaylar = etkenAdaylari(etkenMadde)
  if (!adaylar.length) return null
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), ZAMAN_ASIMI_MS)
  try {
    for (const aday of adaylar) {
      const kaynak = await etiketAra(aday, form, fetchFn, ctrl.signal)
      if (kaynak) return kaynak
    }
    return null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}
