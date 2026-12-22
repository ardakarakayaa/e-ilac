import * as depo from './veri/depo.js'
import { dinlemeAdresi } from './ortak/ag.js'
import { sunucuOlustur } from './sunucu.js'

const port = Number(process.env.RADAR_PORT || 4003)
const host = dinlemeAdresi(process.env.RADAR_HOST)
sunucuOlustur({ depo }).listen(port, host, () => {
  console.log(`IlacRadar SOAP/REST ${host}:${port}`)
})
