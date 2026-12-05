import { test as bas, expect, type Page } from '@playwright/test'
import { E2E_ADMIN } from '../playwright.config'

// Gemensam grund för alla E2E-tester:
// - Cookie-rutan är redan besvarad, så att den inte ligger över knappar i
//   botten av skärmen.
// - Google Analytics får ett tomt svar, så att testerna inte räknas som
//   besökare i den riktiga statistiken.
export async function förbered(page: Page) {
  await page.addInitScript(() => localStorage.setItem('cookie_consent', 'necessary'))
  for (const värd of ['**/www.googletagmanager.com/**', '**/*google-analytics.com/**']) {
    await page.route(värd, (r) => r.fulfill({ status: 200, body: '' }))
  }
}

export const test = bas.extend({
  page: async ({ page }, anvand) => {
    await förbered(page)
    await anvand(page)
  },
})

export { expect }

export const ärMobil = (projekt: string) => projekt === 'mobil'

export async function loggaInSomAdmin(page: Page) {
  await page.goto('/login')
  await page.getByPlaceholder('din@epost.se').fill(E2E_ADMIN.email)
  await page.getByPlaceholder('••••••••').fill(E2E_ADMIN.password)
  await page.getByRole('button', { name: 'Logga in', exact: true }).click()
  await expect(page).not.toHaveURL(/\/login/)
}
