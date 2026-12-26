import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import { temaUygula } from './yardimci/tema'
import './style.css'

temaUygula()
createApp(App).use(router).mount('#app')
