import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

// Geliştirmede /api istekleri gateway'e yönlendirilir. Gateway başka portta
// çalışıyorsa (örn. 8080'i Tomcat kullanıyorsa) frontend/.env.local içine:
//   GATEWAY_ADRES=http://localhost:8090
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [vue(), tailwindcss()],
    server: {
      port: 5173,
      proxy: { '/api': process.env.GATEWAY_ADRES || env.GATEWAY_ADRES || 'http://localhost:8080' },
    },
  }
})
