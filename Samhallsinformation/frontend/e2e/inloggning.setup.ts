import { test as setup } from '@playwright/test'
import { ADMIN_INLOGGNING } from '../playwright.config'
import { förbered, loggaInSomAdmin } from './hjalp'

// Loggar in som admin en gång och sparar inloggningen (tokens i localStorage).
// Backend tillåter bara 5 inloggningar per minut och IP, så testerna delar på
// den här i stället för att logga in var för sig.
setup('logga in som admin', async ({ page }) => {
  await förbered(page)
  await loggaInSomAdmin(page)
  await page.context().storageState({ path: ADMIN_INLOGGNING })
})
