import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import { temaUygula } from './yardimci/tema'
import './style.css'

temaUygula()

const kisayol = new URLSearchParams(location.search).get('rota')
  || window.EIlacNative?.kisayolRota?.()
if (kisayol) location.hash = `#${kisayol.startsWith('/') ? kisayol : `/${kisayol}`}`

createApp(App).use(router).mount('#app')
