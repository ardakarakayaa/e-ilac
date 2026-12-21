// T.C. Sağlık Bakanlığı Ulusal Çocukluk Dönemi Aşılama Takvimi (2026) ve Erişkin Dönemi Aşı Uygulamaları.
// Kaynak: asi_karti_2026.pdf ("*1 Eylül 2026 tarihi itibarıyla güncellenmiştir"), asi.saglik.gov.tr.
// database/16_yakin_asi_ilac_tanima.sql'deki dbo.AsiTanim MERGE listesiyle BİREBİR aynı tutulmalıdır
// (test/takvim.test.js bu dosyayı SQL dosyasıyla karşılaştırır).

export const TAKVIM_2026 = {
  surum: '2026',
  guncellemeTarihi: '2026-09-01',
  kaynak: 'T.C. Sağlık Bakanlığı - Ulusal Çocukluk Dönemi Aşılama Takvimi (asi.saglik.gov.tr)',
  donemler: [
    { ay: 0, etiket: 'Doğum' },
    { ay: 2, etiket: '2. ay sonu' },
    { ay: 4, etiket: '4. ay sonu' },
    { ay: 6, etiket: '6. ay sonu' },
    { ay: 9, etiket: '9. ay sonu' },
    { ay: 12, etiket: '12. ay sonu' },
    { ay: 18, etiket: '18. ay sonu' },
    { ay: 24, etiket: '24. ay sonu' },
    { ay: 48, etiket: '48. ay' },
    { ay: 156, etiket: '13 yaş' },
  ],
  asilar: [
    { kod: 'HEPB', kisaAd: 'Hep-B', ad: 'Hepatit B', dozlar: [{ sira: 1, etiket: 'I', ay: 0 }] },
    { kod: 'BCG', kisaAd: 'BCG', ad: 'BCG (Verem)', dozlar: [{ sira: 1, etiket: 'I', ay: 2 }] },
    {
      kod: 'KPA',
      kisaAd: 'KPA',
      ad: 'Konjuge Pnömokok',
      dozlar: [
        { sira: 1, etiket: 'I', ay: 2 },
        { sira: 2, etiket: 'II', ay: 4 },
        { sira: 3, etiket: 'RAPEL', ay: 12 },
      ],
    },
    {
      kod: 'DABT-IPA-HIB-HEPB',
      kisaAd: 'DaBT-İPA-Hib-HepB',
      ad: "6'lı Karma (DaBT-İPA-Hib-HepB)",
      aciklama: 'Difteri, asellüler Boğmaca, Tetanos, inaktif Polio, Hemofilus influenza tip b, Hepatit B',
      dozlar: [
        { sira: 1, etiket: 'I', ay: 2 },
        { sira: 2, etiket: 'II', ay: 4 },
        { sira: 3, etiket: 'III', ay: 6 },
        { sira: 4, etiket: 'RAPEL', ay: 18 },
      ],
    },
    {
      kod: 'OPA',
      kisaAd: 'OPA',
      ad: 'Oral Polio',
      dozlar: [
        { sira: 1, etiket: 'I', ay: 6 },
        { sira: 2, etiket: 'II', ay: 18 },
      ],
    },
    {
      kod: 'VAR',
      kisaAd: 'Suçiçeği',
      ad: 'Suçiçeği',
      dozlar: [
        { sira: 1, etiket: 'I', ay: 12 },
        { sira: 2, etiket: 'II', ay: 48 },
      ],
    },
    {
      kod: 'KKK',
      kisaAd: 'KKK',
      ad: 'Kızamık-Kızamıkçık-Kabakulak',
      dozlar: [
        { sira: 1, etiket: 'EK DOZ', ay: 9 },
        { sira: 2, etiket: 'I', ay: 12 },
        { sira: 3, etiket: 'II', ay: 48 },
      ],
    },
    {
      kod: 'HEPA',
      kisaAd: 'Hep-A',
      ad: 'Hepatit A',
      dozlar: [
        { sira: 1, etiket: 'I', ay: 18 },
        { sira: 2, etiket: 'II', ay: 24 },
      ],
    },
    { kod: 'DABT-IPA', kisaAd: 'DaBT-İPA', ad: "4'lü Karma (DaBT-İPA)", dozlar: [{ sira: 1, etiket: 'RAPEL', ay: 48 }] },
    { kod: 'TD', kisaAd: 'Td', ad: 'Erişkin Tetanoz-Difteri (Td)', dozlar: [{ sira: 1, etiket: 'RAPEL', ay: 156 }] },
  ],
  kisaltmalar: {
    RAPEL: 'Pekiştirme doz aşısı',
    'EK DOZ': 'Takvim dışı ek doz (KKK, 9. ay sonu)',
  },
}

// Erişkin Dönemi Aşı Uygulamaları (aynı kartın 1. sayfası). Takvim üretilmez; bilgi ve hatırlatma amaçlıdır.
export const ERISKIN_2026 = {
  saglikliEriskin: ['Td: Erişkin Tetanos difteri'],
  gebeler: ['Tdab: Erişkin Tetanos, difteri, asellüler boğmaca', 'Td: Erişkin Tetanos difteri', 'Grip'],
  yas65VeUzeri: ['Pnömokok', 'Grip'],
  riskGrubu: ['Hepatit B', 'Hepatit A', 'Pnömokok', 'Grip', 'Meningokok', 'Suçiçeği', 'KKK: Kızamık, Kızamıkçık, Kabakulak'],
  not: 'Bilgi için doktorunuza başvurunuz. asi.saglik.gov.tr',
}

export function donemEtiketi(ay) {
  return TAKVIM_2026.donemler.find((d) => d.ay === ay)?.etiket ?? `${ay}. ay`
}

// Düz liste (kod, sira, ay, etiket) - SQL ile karşılaştırma ve UI tablosu için.
export function dozListesi() {
  return TAKVIM_2026.asilar.flatMap((a) => a.dozlar.map((d) => ({ kod: a.kod, ad: a.ad, ...d })))
}
