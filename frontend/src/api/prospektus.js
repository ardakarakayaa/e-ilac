// Prospektüs sohbeti: MSSQL dbo.Prospektus özeti
import { apiPost } from './istemci'

export const prospektusSohbet = ({ ilacId, barkod, soru }) =>
  apiPost('/api/prospektus/sohbet', {
    ...(ilacId ? { ilacId } : {}),
    ...(barkod ? { barkod } : {}),
    soru,
  })
