import type { CanonicalEvent } from '../types'

// Läget i dag: det som visas överst på startsidan i den nya designen (flaggan
// ny_design). Bara Kritisk och Viktigt från i dag. Allt annat hamnar i flödet
// under.

// Platserna som besökaren valt i platsfiltret (samma nyckel som Platsfilter).
export const VALDA_PLATSER_NYCKEL = 'si_platsfilter_val'

export function läsValdaPlatser(): string[] {
  try {
    const rå = localStorage.getItem(VALDA_PLATSER_NYCKEL)
    const tolkat = rå ? JSON.parse(rå) : []
    return Array.isArray(tolkat) ? tolkat.filter((p) => typeof p === 'string') : []
  } catch {
    return []
  }
}

function sammaDag(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

export interface DagensLäge {
  kritiska: CanonicalEvent[]
  viktiga: CanonicalEvent[]
}

/**
 * Kritiska larm gäller alla, oavsett plats. Viktiga händelser tas från
 * platsernas händelser när platser är valda, annars från hela flödet.
 */
export function dagensLäge(
  alla: CanonicalEvent[],
  platsernas: CanonicalEvent[] | null,
  nu: Date,
): DagensLäge {
  const iDag = (e: CanonicalEvent) => sammaDag(new Date(e.publishedAt), nu)
  const nyastFörst = (a: CanonicalEvent, b: CanonicalEvent) =>
    new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()

  const kritiska = alla.filter((e) => e.severity === 'Kritisk' && iDag(e)).sort(nyastFörst)

  const sedda = new Set<string>()
  const viktiga = (platsernas ?? alla)
    .filter((e) => e.severity === 'Viktigt' && iDag(e))
    .filter((e) => (sedda.has(e.id) ? false : (sedda.add(e.id), true)))
    .sort(nyastFörst)

  return { kritiska, viktiga }
}

/** Om de valda platsernas händelser är hämtade: "laddar" och "fel" är aldrig "inget har hänt". */
export type Platsstatus = 'klar' | 'laddar' | 'fel'

/** Rubriken i headern, till exempel "1 kritiskt larm och 2 viktiga händelser i dag". */
export function lägesrubrik(
  { kritiska, viktiga }: DagensLäge,
  harPlatser: boolean,
  platsstatus: Platsstatus = 'klar',
): string {
  if (platsstatus === 'laddar') return 'Hämtar läget för dina platser...'
  if (platsstatus === 'fel') return 'Vi kunde inte hämta läget för dina platser'
  const k = kritiska.length
  const v = viktiga.length
  const delar: string[] = []
  if (k > 0) delar.push(k === 1 ? '1 kritiskt larm' : `${k} kritiska larm`)
  if (v > 0) delar.push(v === 1 ? '1 viktig händelse' : `${v} viktiga händelser`)
  if (delar.length === 0)
    return harPlatser
      ? 'Inga viktiga händelser för dina platser i dag'
      : 'Inga viktiga händelser i dag'
  return `${delar.join(' och ')} i dag`
}

/** Texten på platsknappen: "Hela landet", "Kungälv" eller "Kungälv + 1". */
export function platsetikett(platser: string[]): string {
  if (platser.length === 0) return 'Hela landet'
  if (platser.length === 1) return platser[0]
  return `${platser[0]} + ${platser.length - 1}`
}

/** "Onsdag 23 december". */
export function datumrubrik(nu: Date): string {
  const text = nu.toLocaleDateString('sv-SE', { weekday: 'long', day: 'numeric', month: 'long' })
  return text.charAt(0).toUpperCase() + text.slice(1)
}
