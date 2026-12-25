// Ortak yükleyici: kilitli ekranlar giriş yokken bu yolu çağırmaz.
// Giriş varken hata olursa örnek veriye düşmez; ekran hatayı gösterir.
import { oturumVar } from './istemci'

export async function yukle(sunucudan, ornek) {
  if (!oturumVar()) return { kaynak: 'ornek', neden: 'Giriş yapılmadı', ...ornek() }
  try {
    return { kaynak: 'sunucu', ...(await sunucudan()) }
  } catch (e) {
    return {
      kaynak: 'hata',
      neden: e.mesaj || (e.durum === 401 ? 'Oturum süresi dolmuş' : 'Sunucu yanıt vermedi'),
      liste: [],
    }
  }
}
