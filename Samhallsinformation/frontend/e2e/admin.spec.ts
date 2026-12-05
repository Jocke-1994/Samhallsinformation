import { test, expect, ärMobil } from './hjalp'
import { ADMIN_INLOGGNING, E2E_ADMIN } from '../playwright.config'

// Inloggad admin. Inloggningen görs en gång i inloggning.setup.ts.
test.describe('inloggad som admin', () => {
  test.use({ storageState: ADMIN_INLOGGNING })

  test('ser Mitt flöde i menyn', async ({ page }, info) => {
    await page.goto('/')
    if (ärMobil(info.project.name)) await page.getByRole('button', { name: 'Öppna meny' }).click()
    await expect(page.getByRole('button', { name: 'Mitt flöde' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Logga in' })).toHaveCount(0)
  })

  test('adminpanelen öppnas på översikten', async ({ page }) => {
    await page.goto('/admin')
    // Exakt /admin: en utloggad användare skickas till /login?redirect=/admin.
    await expect(page).toHaveURL(/\/admin$/)
    // Översikten är huvudadminens startsektion (SECTION_LABELS i AdminPage.tsx).
    await expect(page.getByRole('heading', { level: 1, name: 'Översikt' })).toBeVisible()
  })
})

// Bara i ett projekt: varje försök räknas mot inloggningsgränsen (5 per minut).
test('fel lösenord loggar inte in', async ({ page }, info) => {
  test.skip(info.project.name !== 'dator', 'körs bara i datorstorlek')
  await page.goto('/login')
  await page.getByPlaceholder('din@epost.se').fill(E2E_ADMIN.email)
  await page.getByPlaceholder('••••••••').fill('fel-losenord')
  const svar = page.waitForResponse((r) => r.url().includes('/api/auth/login'))
  await page.getByRole('button', { name: 'Logga in', exact: true }).click()
  expect((await svar).status()).toBe(401)
  await expect(page.getByText('Felaktigt e-post eller lösenord')).toBeVisible()
  await expect(page).toHaveURL(/\/login$/)
  expect(await page.evaluate(() => localStorage.getItem('si_token'))).toBeNull()
})
