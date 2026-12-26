// KPI raporu: GET /api/raporlar/kpi (ADMIN, DOKTOR), POST /api/raporlar/kpi/yenile (ADMIN)
import { apiGet, apiPost } from './istemci'

export const kpiGetir = (ay = 12) => apiGet(`/api/raporlar/kpi?ay=${ay}`)
export const kpiYenile = (gun = 35) => apiPost('/api/raporlar/kpi/yenile', { gun })
export const olapGetir = () => apiGet('/api/raporlar/olap')
