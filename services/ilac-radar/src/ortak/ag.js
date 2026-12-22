// Ag ayarlari: servisler varsayilan olarak yalniz bu makineden erisilir (127.0.0.1).
// Disariya acmak icin ilgili *_HOST degiskeni acikca verilir (ornek: 0.0.0.0). Servisler gateway arkasinda calisir.
export const VARSAYILAN_HOST = '127.0.0.1'

export function dinlemeAdresi(deger) {
  return typeof deger === 'string' && deger.trim() !== '' ? deger.trim() : VARSAYILAN_HOST
}
