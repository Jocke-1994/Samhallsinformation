// Tar bort E2E-databasen och sparad inloggning innan backend startar, så att
// varje körning börjar från en tom databas. Körs med e2e/.data som arbetsmapp.
import { readdirSync, rmSync } from 'node:fs'

for (const fil of readdirSync('.')) {
  if (fil.endsWith('.db') || fil.includes('.db-') || fil.endsWith('.json')) rmSync(fil)
}
