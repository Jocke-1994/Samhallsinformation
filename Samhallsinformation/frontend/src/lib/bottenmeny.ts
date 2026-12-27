// Var bottenmenyn i den nya designen visas, och vilka sidor som hör till Konto.

// Sidor där menyn visas. Registreringen och sidorna man når från ett mejl har ingen
// meny, så att man inte blir distraherad. Admin har en egen bottenmeny.
const SIDOR_MED_MENY = [
  '/',
  '/profil',
  '/om',
  '/kallor',
  '/villkor',
  '/uppdateringar',
  '/login',
  '/forgot-password',
]

// Sidor som hör till Konto (för besökare: Mer).
export const KONTOSIDOR = [
  '/profil',
  '/om',
  '/villkor',
  '/uppdateringar',
  '/login',
  '/forgot-password',
]

/** Skickas med till startsidan när en flik i bottenmenyn trycks. */
export type BottenmenyVal = 'läget' | 'ämnen' | 'sök'

/** Startsidans adress visar fliken Ämnen, eller ett ämne som öppnats därifrån. */
export function visarÄmnen(params: URLSearchParams): boolean {
  return params.has('amne') || params.get('vy') === 'amnen'
}

/** Startsidans adress visar fliken Sök, med eller utan sökord. */
export function visarSök(params: URLSearchParams): boolean {
  return params.has('sok') || params.get('vy') === 'sok'
}

export function visaBottenmeny(sökväg: string, nyDesign: boolean): boolean {
  return nyDesign && SIDOR_MED_MENY.includes(sökväg)
}
