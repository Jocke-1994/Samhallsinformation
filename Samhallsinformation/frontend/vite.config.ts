import { configDefaults, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import type { Plugin } from 'vite'

// Lägger commiten som bygget kommer från i index.html, så att kontrollen
// efter deploy (.github/workflows/efter-deploy.yml) kan vänta på just den
// versionen. Vercel sätter VERCEL_GIT_COMMIT_SHA vid varje bygge från GitHub.
function byggVersion(): Plugin {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA ?? ''
  const version = /^[0-9a-f]{40}$/.test(sha) ? sha : 'okand'
  return {
    name: 'bygg-version',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { name: 'si-version', content: version }, injectTo: 'head' },
    ],
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), byggVersion()],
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
