import { configDefaults, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.ts',
    // E2E-testerna i e2e/ körs av Playwright (npm run test:e2e), inte av Vitest.
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
  server: {
    // Tillåter tillfälliga cloudflared-tunnlar (trycloudflare.com) för att
    // testa dev-servern på mobilen — påverkar bara lokal dev, inte bygget.
    allowedHosts: ['.trycloudflare.com'],
    proxy: {
      '/api': {
        // E2E-testerna kör backend på en egen port (playwright.config.ts).
        target: process.env.API_PROXY_TARGET ?? 'http://localhost:5000',
        changeOrigin: true,
      },
    },
  },
})
