import type { Source } from '../types'

// Hjälpfunktioner för sidomenyn med ämnen (skiva 3, flaggan meny_amnen).

const STANDARD_AMNE = 'Myndighetsnyheter'

export function gruppensAmne(grupp: Source[] | undefined): string {
  return grupp?.find((s) => s.amne)?.amne ?? STANDARD_AMNE
}

/** Aktiva källor per kortnamn. */
export function grupperaKällor(sources: Source[]): Map<string, Source[]> {
  const grupper = new Map<string, Source[]>()
  for (const s of sources)
    if (s.isActive) grupper.set(s.shortName, [...(grupper.get(s.shortName) ?? []), s])
  return grupper
}

// Kortnamnen per ämne, i menyns ämnesordning. Ämnen utan källor tas inte med.
// Ämnen som inte finns i listan (t.ex. om ämneslistan inte gick att hämta)
// läggs sist i bokstavsordning, med Myndighetsnyheter allra sist, så att
// ordningen aldrig beror på i vilken ordning källorna råkar komma.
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
  const ovriga = [...perAmne.keys()]
    .filter((a) => !amnen.includes(a))
    .sort((a, b) => (a === STANDARD_AMNE ? 1 : b === STANDARD_AMNE ? -1 : a.localeCompare(b, 'sv')))
  const ordning = [...amnen, ...ovriga]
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

// Ny helordning när en delmängd (Mina källor) sorterats om: delmängdens
// platser i helordningen behålls, men fylls i den nya ordningen.
export function flyttaInomDelmangd(ordning: string[], nyDelmangd: string[]): string[] {
  const del = new Set(nyDelmangd)
  let i = 0
  return ordning.map((k) => (del.has(k) ? nyDelmangd[i++] : k))
}

/**
 * Följer användaren gruppen (källor med samma kortnamn)? Räcker att en av
 * källorna följs: servern följer hela gruppen på en gång, så en delvis följd
 * grupp uppstår bara när en ny källa lagts till i den efteråt. Samma regel i
 * menyn (Mina källor) och på sidan Alla källor.
 */
export function foljerGrupp(ids: number[], foljda: ReadonlySet<number>): boolean {
  return ids.some((id) => foljda.has(id))
}
