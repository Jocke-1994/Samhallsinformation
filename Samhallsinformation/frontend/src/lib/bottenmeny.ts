// Var bottenmenyn i den nya designen visas, och vilka sidor som hör till Konto.

// Sidor där menyn visas. Inloggning, registrering och liknande sidor har ingen
// meny, så att man inte blir distraherad. Admin har en egen bottenmeny.
const SIDOR_MED_MENY = ['/', '/profil', '/om', '/kallor', '/villkor', '/uppdateringar']

// Sidor som hör till Konto (för besökare: Mer).
export const KONTOSIDOR = ['/profil', '/om', '/villkor', '/uppdateringar']

/** Skickas med till startsidan när en flik i bottenmenyn trycks. */
export type BottenmenyVal = 'läget' | 'ämnen'

/** Startsidans adress visar fliken Ämnen, eller ett ämne som öppnats därifrån. */
export function visarÄmnen(params: URLSearchParams): boolean {
  return params.has('amne') || params.get('vy') === 'amnen'
}

export function visaBottenmeny(sökväg: string, nyDesign: boolean): boolean {
  return nyDesign && SIDOR_MED_MENY.includes(sökväg)
}
