import type { CanonicalEvent } from '../types'
import type { DagensLäge } from './laget'
import { posttid, type Flödespost, type Händelsegrupp } from './ihopslagning'

// Tidslinjen under korten på den nya startsidan (flaggan ny_design): vilka
// händelser som är med, hur de delas upp i dagar och texterna på raderna.

/** Saknas geografi räknas informationen som nationell. */
export function platsnamn(e: Pick<CanonicalEvent, 'geography' | 'isNational'>): string {
  return e.isNational || !e.geography?.trim() ? 'Hela landet' : e.geography
}

/**
 * Allt som inte redan visas som kort, nyast först. Med valda platser visas
 * platsernas händelser, det som gäller hela landet och kritiska larm.
 */
export function tidslinjensHändelser(
  alla: CanonicalEvent[],
  platsernas: CanonicalEvent[] | null,
  läge: DagensLäge,
): CanonicalEvent[] {
  const urval = platsernas
    ? [
        ...platsernas,
        ...alla.filter((e) => e.severity === 'Kritisk' || platsnamn(e) === 'Hela landet'),
      ]
    : alla
  const uteslut = new Set([...läge.kritiska, ...läge.viktiga].map((e) => e.id))
  const unika = new Map<string, CanonicalEvent>()
  for (const e of urval) if (!uteslut.has(e.id)) unika.set(e.id, e)
  return [...unika.values()].sort(
    (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime(),
  )
}

/** "I dag", "I går" eller "21 december". */
export function dagsetikett(iso: string, nu: Date): string {
  const dag = new Date(iso)
  if (dag.toDateString() === nu.toDateString()) return 'I dag'
  const igår = new Date(nu)
  igår.setDate(nu.getDate() - 1)
  if (dag.toDateString() === igår.toDateString()) return 'I går'
  return dag.toLocaleDateString('sv-SE', { day: 'numeric', month: 'long' })
}

export interface Dag {
  nyckel: string
  etikett: string
  poster: Flödespost[]
}

/** Delar upp poster (nyast först) i dagar. */
export function delaIDagar(poster: Flödespost[], nu: Date): Dag[] {
  const dagar: Dag[] = []
  for (const post of poster) {
    const nyckel = new Date(posttid(post)).toDateString()
    const sista = dagar.at(-1)
    if (sista?.nyckel === nyckel) sista.poster.push(post)
    else dagar.push({ nyckel, etikett: dagsetikett(posttid(post), nu), poster: [post] })
  }
  return dagar
}

/**
 * "3 händelser: stöld, kontroll". Typerna är källans egna (i dag bara
 * Polisen har dem) och visas bara när alla händelser i gruppen har en.
 */
export function gruppText(grupp: Händelsegrupp): string {
  const antal = `${grupp.händelser.length} händelser`
  const typer = grupp.händelser.map((e) => e.eventType?.trim())
  if (typer.some((t) => !t)) return antal
  return `${antal}: ${[...new Set(typer)].join(', ').toLowerCase()}`
}
