export const TUR = {
  doktor: { ad: 'Doktor randevusu', renk: '#1d4ed8', ikon: 'doktor' },
  asi: { ad: 'Aşı', renk: '#0f766e', ikon: 'asi' },
  ilac: { ad: 'İlaç', renk: 'var(--tur-ilac)', ikon: 'hap' },
}
// Erişkin aşısı randevu olarak, branşı "Aşı" yazılarak kaydedilir.
export const randevuTuru = (r) => (/^aşı(\s|$|l)/.test((r.brans ?? '').trim().toLocaleLowerCase('tr-TR')) ? 'asi' : 'doktor')
