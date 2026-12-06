import { sunucuOlustur } from './sunucu.js'

const port = Number(process.env.RADAR_PORT || 4003)
sunucuOlustur().listen(port, () => {
  console.log(`IlacRadar SOAP/REST ${port}`)
})
