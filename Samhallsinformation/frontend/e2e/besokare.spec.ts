import { test, expect, ärMobil } from './hjalp'
import type { Page } from '@playwright/test'

// Det en besökare (utloggad) gör: läser flödet, byter källa, läser om-sidorna.

async function öppnaMenyOmMobil(page: Page, projekt: string) {
  if (ärMobil(projekt)) await page.getByRole('button', { name: 'Öppna meny' }).click()
}

test('API:et svarar via frontend', async ({ request }) => {
  const svar = await request.get('/api/sources')
  expect(svar.status()).toBe(200)
  const källor = await svar.json()
  expect(Array.isArray(källor)).toBe(true)
  expect(källor.length).toBeGreaterThan(0)
})

test('startsidan visar flödet utan fel i konsolen', async ({ page }) => {
  const fel: string[] = []
  page.on('pageerror', (e) => fel.push(e.message))
  // "Failed to load resource" gäller även externa resurser och API-svar som
  // 401/404. Egna API-fel fångas i stället av response-lyssnaren nedan.
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) fel.push(m.text())
  })
  // Egna API-anrop som misslyckas med serverfel.
  page.on('response', (r) => {
    if (r.url().includes('/api/') && r.status() >= 500) fel.push(`${r.status()} ${r.url()}`)
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'Senaste Nytt' })).toBeVisible()
  await page.waitForLoadState('networkidle')
  expect(fel).toEqual([])
})

test('besökaren ser Logga in och Skapa konto men inte Mitt flöde', async ({ page }, info) => {
  await page.goto('/')
  await öppnaMenyOmMobil(page, info.project.name)
  await expect(page.getByRole('link', { name: 'Logga in' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Skapa konto' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Mitt flöde' })).toHaveCount(0)
})

test('välja en källa visar den källans flöde', async ({ page }, info) => {
  await page.goto('/')
  await öppnaMenyOmMobil(page, info.project.name)
  await page.getByRole('button', { name: 'Polisen', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Polisen' })).toBeVisible()
})

for (const sida of ['/om', '/villkor', '/uppdateringar']) {
  test(`sidan ${sida} laddar`, async ({ page }) => {
    await page.goto(sida)
    await expect(page.getByText('Sidan finns inte')).toHaveCount(0)
    await expect(page.getByRole('heading').first()).toBeVisible()
  })
}

test('okänd adress visar Sidan finns inte', async ({ page }) => {
  await page.goto('/finns-inte-alls')
  await expect(page.getByText('Sidan finns inte')).toBeVisible()
})
