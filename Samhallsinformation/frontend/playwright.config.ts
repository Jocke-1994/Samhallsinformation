import { defineConfig, devices } from '@playwright/test'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// E2E-tester: hela sajten i en riktig webbläsare, i dator- och mobilstorlek.
//
// Playwright startar två servrar innan testerna körs:
// 1. Backend (dotnet run) mot en tom SQLite-databas i e2e/.data/. Ingen
//    Postgres behövs; Postgres-specifika saker täcks av backend.Tests.
// 2. Frontend som byggd app (vite build + vite preview), alltså samma kod som
//    driftsätts. Preview skickar /api vidare till backend (server.proxy).
//
// Admin seedas av backend från ADMIN_EMAIL/ADMIN_PASSWORD nedan. Det är ett
// testkonto som bara finns i den tillfälliga databasen.
//
// E2E-backend kör på en egen port (5055), så att en backend du redan kör
// lokalt på 5000 aldrig återanvänds av misstag. Databasen tas bort före varje
// start (e2e/rensa-data.mjs), så varje körning börjar från noll.
//
// Bakgrundstjänsterna är igång som vanligt och hämtar från riktiga källor
// (Polisen, SMHI …). Testerna förutsätter därför inte att flödet har innehåll.

const har = path.dirname(fileURLToPath(import.meta.url))
const backend = path.resolve(har, '../backend')
const dataMapp = path.resolve(har, 'e2e/.data')

// Admins sparade inloggning. Skapas av inloggning.setup.ts, används av admin.spec.ts.
export const ADMIN_INLOGGNING = path.resolve(har, 'e2e/.data/admin.json')

export const E2E_ADMIN = {
  email: 'e2e-admin@example.test',
  password: 'E2e-Test-Losen-123!',
}

// Playwright skickar med hela skalets miljö till servrarna. Är någon av de här
// satta skulle E2E-backend köra mot en riktig Postgres (och seeda testadmin
// där). Stoppa hellre. (Frontendens variabler sätts uttryckligen nedan.)
for (const namn of ['DATABASE_URL', 'PGHOST']) {
  // Även ett tomt värde: backend kollar bara att variabeln finns.
  if (process.env[namn] !== undefined)
    throw new Error(`E2E: ta bort ${namn} ur miljön innan testerna körs.`)
}

const ci = !!process.env.CI
const backendPort = 5055

export default defineConfig({
  testDir: './e2e',
  outputDir: './e2e/.resultat',
  fullyParallel: false,
  // Inloggning har en gräns på 5 försök per minut och IP. En arbetare håller
  // ordningen förutsägbar.
  workers: 1,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: ci ? [['github'], ['html', { open: 'never', outputFolder: 'e2e/.rapport' }]] : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'sv-SE',
    timezoneId: 'Europe/Stockholm',
  },
  projects: [
    // Loggar in som admin en gång och sparar inloggningen (se inloggning.setup.ts).
    { name: 'inloggning', testMatch: /.*\.setup\.ts/ },
    {
      name: 'dator',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
      dependencies: ['inloggning'],
    },
    { name: 'mobil', use: { ...devices['Pixel 7'] }, dependencies: ['inloggning'] },
  ],
  webServer: [
    {
      command: `node ../rensa-data.mjs && dotnet run --project "${backend}" --no-launch-profile`,
      cwd: dataMapp,
      url: `http://localhost:${backendPort}/api/sources`,
      timeout: 240_000,
      // Alltid en ny backend: en gammal process har gammal data och gamla
      // inloggningsförsök i sin spärr (5 per minut).
      reuseExistingServer: false,
      // I CI syns backendens logg om den inte startar.
      stdout: ci ? 'pipe' : 'ignore',
      stderr: 'pipe',
      env: {
        ASPNETCORE_ENVIRONMENT: 'Development',
        ASPNETCORE_URLS: `http://localhost:${backendPort}`,
        ALLOWED_ORIGINS: 'http://localhost:4173',
        ADMIN_EMAIL: E2E_ADMIN.email,
        ADMIN_PASSWORD: E2E_ADMIN.password,
        ADMIN_NAME: 'E2E Admin',
        // Backend kräver en Resend-nyckel för att starta e-posttjänsten, även när
        // inget mejl skickas. En låtsasnyckel avvisas av Resend, så inga riktiga
        // mejl kan gå ut från testerna.
        RESEND_API_KEY: 're_e2e_ingen_riktig_nyckel',
      },
    },
    {
      command: 'npm run build && npx vite preview --port 4173 --strictPort',
      url: 'http://localhost:4173',
      timeout: 180_000,
      reuseExistingServer: false,
      // Preview skickar /api till E2E-backend i stället för 5000 (se vite.config.ts).
      env: {
        API_PROXY_TARGET: `http://localhost:${backendPort}`,
        // Sätts här så att varken skalet eller en lokal .env.local kan bygga
        // frontend mot en annan backend eller med mockdata.
        VITE_API_URL: '',
        VITE_USE_MOCK: 'false',
        VITE_SHOW_MOCK_UI: 'false',
      },
    },
  ],
})
