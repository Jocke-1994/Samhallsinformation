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

/**
 * Har källan sagt när varningen slutar gälla avgör det, annars räknas det som
 * publicerats i dag. Samma regel som Aktuella på servern.
 */
export function ärAktuell(e: CanonicalEvent, nu: Date): boolean {
  return e.gallerTill ? new Date(e.gallerTill) > nu : sammaDag(new Date(e.publishedAt), nu)
}

/** En varning från en tidigare dag som fortfarande gäller. */
export function gällerSedanTidigare(e: CanonicalEvent, nu: Date): boolean {
  return !!e.gallerTill && ärAktuell(e, nu) && !sammaDag(new Date(e.publishedAt), nu)
}

export interface DagensLäge {
  kritiska: CanonicalEvent[]
  viktiga: CanonicalEvent[]
}

export const TRAFIKÄMNE = 'Trafik och resor'

/**
 * Ett larm visas överst för alla, oavsett plats. Trafikverket märker flera tiotal
 * olyckor och bilhaverier om dagen som Kritisk. De behåller sitt märke men räknas
 * till viktiga händelser, så att de följer platsen och inte tränger undan ett VMA.
 */
export function ärLarm(e: CanonicalEvent, trafikkällor: ReadonlySet<number>): boolean {
  return e.severity === 'Kritisk' && !trafikkällor.has(e.sourceId)
}

/**
 * Larm gäller alla, oavsett plats. Viktiga händelser tas från platsernas
 * händelser när platser är valda, annars från hela flödet.
 */
export function dagensLäge(
  alla: CanonicalEvent[],
  platsernas: CanonicalEvent[] | null,
  nu: Date,
  trafikkällor: ReadonlySet<number> = new Set(),
): DagensLäge {
  const nyastFörst = (a: CanonicalEvent, b: CanonicalEvent) =>
    new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()

  const kritiska = alla.filter((e) => ärLarm(e, trafikkällor) && ärAktuell(e, nu)).sort(nyastFörst)

  const sedda = new Set<string>()
  const viktiga = (platsernas ?? alla)
    .filter((e) => e.severity !== 'Bra att veta' && !ärLarm(e, trafikkällor) && ärAktuell(e, nu))
    .filter((e) => (sedda.has(e.id) ? false : (sedda.add(e.id), true)))
    .sort(nyastFörst)

  return { kritiska, viktiga }
}

/** Om det som läget räknas på är hämtat: "laddar" och "fel" är aldrig "inget har hänt". */
export type Platsstatus = 'klar' | 'laddar' | 'fel'

/** Rubriken i headern, till exempel "1 kritiskt larm och 2 viktiga händelser i dag". */
export function lägesrubrik(
  { kritiska, viktiga }: DagensLäge,
  harPlatser: boolean,
  platsstatus: Platsstatus = 'klar',
): string {
  const för = harPlatser ? ' för dina platser' : ''
  if (platsstatus === 'laddar') return `Hämtar läget${för}...`
  if (platsstatus === 'fel') return `Vi kunde inte hämta läget${för}`
  const k = kritiska.length
  const v = viktiga.length
  const delar: string[] = []
  if (k > 0) delar.push(k === 1 ? '1 kritiskt larm' : `${k} kritiska larm`)
  if (v > 0) delar.push(v === 1 ? '1 viktig händelse' : `${v} viktiga händelser`)
  if (delar.length === 0) return `Inga viktiga händelser${för} i dag`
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
