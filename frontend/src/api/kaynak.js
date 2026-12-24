// Ortak yükleyici: giriş yapılmışsa sunucudan okur, olmazsa örnek veriye düşer
// ve nedenini söyler. Ekranlar { kaynak: 'sunucu' | 'ornek', neden?, ... } alır.
import { oturumVar } from './istemci'

const NEDEN = { 401: 'Oturum süresi dolmuş', 403: 'Bu hastayı görme yetkin yok', 404: 'Uç bulunamadı' }

export async function yukle(sunucudan, ornek) {
  if (!oturumVar()) return { kaynak: 'ornek', neden: 'Giriş yapılmadı', ...ornek() }
  try {
    return { kaynak: 'sunucu', ...(await sunucudan()) }
  } catch (e) {
    return { kaynak: 'ornek', neden: NEDEN[e.durum] ?? e.mesaj ?? 'Sunucu yanıt vermedi', ...ornek() }
  }
}
