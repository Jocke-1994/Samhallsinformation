import type { Source } from '../types'

// Hjälpfunktioner för sidomenyn med ämnen (skiva 3, flaggan meny_amnen).

const STANDARD_AMNE = 'Myndighetsnyheter'

export function gruppensAmne(grupp: Source[] | undefined): string {
  return grupp?.find((s) => s.amne)?.amne ?? STANDARD_AMNE
}

// Kortnamnen per ämne, i menyns ämnesordning. Ämnen utan källor tas inte med;
// ett ämne servern inte känner till (bör inte hända) läggs sist.
export function grupperaPerAmne(
  sourceGroups: Map<string, Source[]>,
  amnen: string[],
): { amne: string; kortnamn: string[] }[] {
  const perAmne = new Map<string, string[]>()
  for (const [kortnamn, grupp] of sourceGroups) {
    const amne = gruppensAmne(grupp)
    if (!perAmne.has(amne)) perAmne.set(amne, [])
    perAmne.get(amne)!.push(kortnamn)
  }
  const ordning = [...amnen, ...[...perAmne.keys()].filter((a) => !amnen.includes(a))]
  return ordning
    .filter((a) => perAmne.has(a))
    .map((amne) => ({
      amne,
      kortnamn: perAmne.get(amne)!.sort((a, b) => a.localeCompare(b, 'sv')),
    }))
}

function normalisera(text: string): string {
  return text.toLocaleLowerCase('sv').trim()
}

export function matcharSok(kortnamn: string, grupp: Source[], sok: string): boolean {
  const s = normalisera(sok)
  if (!s) return true
  return (
    normalisera(kortnamn).includes(s) ||
    grupp.some((k) => normalisera(k.name).includes(s)) ||
    normalisera(gruppensAmne(grupp)).includes(s)
  )
}
