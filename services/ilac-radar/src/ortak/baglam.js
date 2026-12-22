// Istek baglami: gelen istegin korelasyon kimligi, servis disina yapilan cagrilara (eczane servisleri,
// kayit defteri) aktarilsin diye AsyncLocalStorage ile tasinir. Kalici durum degildir; istek bitince kaybolur.
import { AsyncLocalStorage } from 'node:async_hooks'

export const istekBaglami = new AsyncLocalStorage()
export const gecerliKorelasyonId = () => istekBaglami.getStore()?.korelasyonId
