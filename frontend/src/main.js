import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import { temaUygula } from './yardimci/tema'
import { yeniYilUygula } from './yardimci/yeniYil'
import './style.css'

temaUygula()
yeniYilUygula()

const kisayol = new URLSearchParams(location.search).get('rota')
  || window.EIlacNative?.kisayolRota?.()
if (kisayol) location.hash = `#${kisayol.startsWith('/') ? kisayol : `/${kisayol}`}`

createApp(App).use(router).mount('#app')
