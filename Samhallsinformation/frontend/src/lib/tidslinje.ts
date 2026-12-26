import type { CanonicalEvent } from '../types'
import { ärLarm, type DagensLäge } from './laget'
import { posttid, type Flödespost, type Händelsegrupp } from './ihopslagning'
import { klockslag } from './tid'

// Tidslinjen under korten på den nya startsidan (flaggan ny_design): vilka
// händelser som är med, hur de delas upp i dagar och texterna på raderna.

/** Saknas geografi räknas informationen som nationell. */
export function platsnamn(e: Pick<CanonicalEvent, 'geography' | 'isNational'>): string {
  return e.isNational || !e.geography?.trim() ? 'Hela landet' : e.geography
}

/**
 * Allt som inte redan visas som kort, nyast först. Med valda platser visas
 * platsernas händelser, det som gäller hela landet och larm.
 */
export function tidslinjensHändelser(
  alla: CanonicalEvent[],
  platsernas: CanonicalEvent[] | null,
  läge: DagensLäge,
  trafikkällor: ReadonlySet<number> = new Set(),
): CanonicalEvent[] {
  const urval = platsernas
    ? [
        ...platsernas,
        ...alla.filter((e) => ärLarm(e, trafikkällor) || platsnamn(e) === 'Hela landet'),
      ]
    : alla
  const uteslut = new Set([...läge.kritiska, ...läge.viktiga].map((e) => e.id))
  const unika = new Map<string, CanonicalEvent>()
  for (const e of urval) if (!uteslut.has(e.id)) unika.set(e.id, e)
  return [...unika.values()].sort(
    (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime(),
  )
}

/**
 * Början av källans text, när rubriken är för kort för att säga vad som hänt.
 * Trafikverkets rubriker är till exempel bara "Olycka".
 */
export function ingress(e: Pick<CanonicalEvent, 'title' | 'content'>): string | null {
  const text = e.content?.replace(/\s+/g, ' ').trim()
  if (!text || text === e.title.trim() || e.title.trim().split(/\s+/).length > 4) return null
  return text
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

/** "11:50" i dag, annars "i går" eller "15 dec". */
export function kortTid(iso: string, nu: Date): string {
  const etikett = dagsetikett(iso, nu)
  if (etikett === 'I dag') return klockslag(iso)
  if (etikett === 'I går') return 'i går'
  const dag = new Date(iso)
  return `${dag.getDate()} ${dag.toLocaleDateString('sv-SE', { month: 'long' }).slice(0, 3)}`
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
