// Prospektüs sohbeti: yerel dbo.Prospektus, yoksa OpenFDA etiket özeti
import { apiPost } from './istemci'

export const prospektusSohbet = ({ ilacId, barkod, soru }) =>
  apiPost('/api/prospektus/sohbet', {
    ...(ilacId ? { ilacId } : {}),
    ...(barkod ? { barkod } : {}),
    soru,
  })
