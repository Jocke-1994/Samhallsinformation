import { ADMIN_NAV, type AdminRoll, type AdminSection } from './adminNavigering'

// Bottenmenyn i adminpanelen på mobil (admin på mobil, steg 7). Högst fyra
// egna sidor; Mer ligger alltid sist så att varje sida går att nå. Ordningen
// sparas på kontot (api/user/adminmeny). null = standardmenyn för rollen.

export const MAX_EGNA_SIDOR = 4

export const STANDARDMENY: Record<AdminRoll, AdminSection[]> = {
  Admin: ['oversikt', 'viktigt-nu', 'kallor', 'support-inbox'],
  Support: ['support-inbox', 'anvandare', 'handelsesok'],
}

/** Kort namn under ikonen. En 360 px skärm har drygt 70 px per flik. */
export const KORT_ETIKETT: Record<AdminSection, string> = {
  oversikt: 'Översikt',
  kallor: 'Källor',
  sandlada: 'Sandlåda',
  'viktigt-nu': 'Just nu',
  uppdateringar: 'Uppdat.',
  faq: 'FAQ',
  anvandare: 'Användare',
  'support-inbox': 'Support',
  handelsesok: 'Sök',
  aktivitetslogg: 'Logg',
  rapporter: 'Rapporter',
  felsökning: 'Felsök',
  impersonation: 'Visa som',
  'feature-flags': 'Flaggor',
  funktionsideer: 'Idéer',
}

/** Sidorna rollen får se, i sidomenyns ordning. */
export function valbaraSidor(roll: AdminRoll): AdminSection[] {
  return ADMIN_NAV.filter((n) => n.roller.includes(roll)).map((n) => n.key)
}

/**
 * Menyn som ska visas. En sparad meny filtreras på vad rollen får se, så att en
 * Admin som förhandsvisar Support-vyn inte får Admin-sidor i menyn.
 */
export function menyFör(
  roll: AdminRoll,
  sparad: AdminSection[] | null | undefined,
): AdminSection[] {
  if (!sparad) return STANDARDMENY[roll]
  const tillåtna = new Set(valbaraSidor(roll))
  return sparad.filter((s) => tillåtna.has(s)).slice(0, MAX_EGNA_SIDOR)
}

export function ärStandard(roll: AdminRoll, sidor: AdminSection[]): boolean {
  const standard = STANDARDMENY[roll]
  return sidor.length === standard.length && sidor.every((s, i) => s === standard[i])
}
