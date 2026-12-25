import { createRouter, createWebHashHistory } from 'vue-router'
import AnaSayfa from './views/AnaSayfa.vue'
import Takvim from './views/Takvim.vue'
import Raporlar from './views/Raporlar.vue'
import Takip from './views/Takip.vue'
import Ilac from './views/Ilac.vue'
import Profil from './views/Profil.vue'
import Ayirtmalarim from './views/Ayirtmalarim.vue'
import Eczaci from './views/Eczaci.vue'

// Hash geçmişi, Capacitor içinde (file:// / capacitor://) sorunsuz çalışır.
export default createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'ana', component: AnaSayfa, meta: { baslik: 'e-İlaç' } },
    { path: '/takvim', name: 'takvim', component: Takvim, meta: { baslik: 'Takvim' } },
    { path: '/takip', name: 'takip', component: Takip, meta: { baslik: 'Takip' } },
    { path: '/ilac', name: 'ilac', component: Ilac, meta: { baslik: 'İlaç' } },
    { path: '/ayirtmalarim', name: 'ayirtmalarim', component: Ayirtmalarim, meta: { baslik: 'Ayırtmalarım' } },
    { path: '/eczaci', name: 'eczaci', component: Eczaci, meta: { baslik: 'Eczacı paneli' } },
    { path: '/raporlar', name: 'raporlar', component: Raporlar, meta: { baslik: 'Raporlar' } },
    { path: '/profil', name: 'profil', component: Profil, meta: { baslik: 'Profil' } },
  ],
})
