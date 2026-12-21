import { createRouter, createWebHashHistory } from 'vue-router'
import AnaSayfa from './views/AnaSayfa.vue'
import Takvim from './views/Takvim.vue'
import Raporlar from './views/Raporlar.vue'
import Profil from './views/Profil.vue'

// Hash geçmişi, Capacitor içinde (file:// / capacitor://) sorunsuz çalışır.
export default createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'ana', component: AnaSayfa, meta: { baslik: 'e-İlaç' } },
    { path: '/takvim', name: 'takvim', component: Takvim, meta: { baslik: 'Takvim' } },
    { path: '/raporlar', name: 'raporlar', component: Raporlar, meta: { baslik: 'Raporlar' } },
    { path: '/profil', name: 'profil', component: Profil, meta: { baslik: 'Profil' } },
  ],
})
