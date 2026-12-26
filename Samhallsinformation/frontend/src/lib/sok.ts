import type { CanonicalEvent, Source } from '../types'
import { gruppensAmne, matcharSok } from './amnesMeny'
import { dagsetikett, ingress } from './tidslinje'
import { klockslag } from './tid'

// Sök i den nya designen (flaggan ny_design): texterna på träffarna och de senaste
// sökningarna, som bara sparas i webbläsaren.

export const SOK_PLATSHÅLLARE = 'Sök händelser, källor eller platser'
/** Så långt bakåt sökningen går. */
export const SOK_DAGAR = 30

const orden = (sökt: string) => sökt.trim().split(/\s+/).filter(Boolean)

/** Alla ställen i texten där något av orden står. Fångas som egna delar av split(). */
function mönster(sökt: string): RegExp | null {
  const alla = orden(sökt)
    .sort((a, b) => b.length - a.length)
    .map((o) => o.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  return alla.length > 0 ? new RegExp(`(${alla.join('|')})`, 'giu') : null
}

export interface Textdel {
  text: string
  träff: boolean
}

/** Delar upp texten så att de sökta orden kan markeras. */
export function delaVidTräff(text: string, sökt: string): Textdel[] {
  const sök = mönster(sökt)
  if (!sök) return [{ text, träff: false }]
  return text
    .split(sök)
    .map((del, i) => ({ text: del, träff: i % 2 === 1 }))
    .filter((del) => del.text !== '')
}

const FÖRE_TRÄFF = 30

/**
 * Raden under rubriken. Står ordet bara i källans text visas texten därifrån, så att
 * det syns varför händelsen är en träff.
 */
export function träffrad(e: CanonicalEvent, sökt: string): string | null {
  const iRubriken = delaVidTräff(e.title, sökt).some((d) => d.träff)
  const text = e.content?.replace(/\s+/g, ' ').trim() ?? ''
  const plats = iRubriken ? -1 : text.search(mönster(sökt) ?? /(?!)/)
  if (plats < 0) return ingress(e)
  if (plats <= FÖRE_TRÄFF) return text
  const början = text.indexOf(' ', plats - FÖRE_TRÄFF)
  return `… ${text.slice(början < plats ? början + 1 : plats)}`
}

/** "11:50" i dag, annars "i går" eller "15 dec". */
export function träfftid(iso: string, nu: Date): string {
  const etikett = dagsetikett(iso, nu)
  if (etikett === 'I dag') return klockslag(iso)
  if (etikett === 'I går') return 'i går'
  const dag = new Date(iso)
  return `${dag.getDate()} ${dag.toLocaleDateString('sv-SE', { month: 'long' }).slice(0, 3)}`
}

/** Källorna där alla sökta ord finns i namnet eller ämnet, i bokstavsordning. */
export function sökKällor(
  källgrupper: Map<string, Source[]>,
  sökt: string,
): { namn: string; grupp: Source[] }[] {
  const alla = orden(sökt)
  if (alla.length === 0) return []
  return [...källgrupper]
    .filter(([namn, grupp]) => alla.every((o) => matcharSok(namn, grupp, o)))
    .map(([namn, grupp]) => ({ namn, grupp }))
    .sort((a, b) => a.namn.localeCompare(b.namn, 'sv'))
}

/** Det som inte hör till någon kommun eller något län saknas bland träffarna. */
export function sökförbehåll(platser: string[]): string | null {
  if (platser.length === 0) return null
  return 'Trafik anges per län, ibland utan plats, och vädervarningar till havs hör inte till något län. De kan därför saknas här.'
}

const MAX_FÖRSLAG = 4

/** En källa per ämne, så att förslagen visar bredden. */
export function sökförslag(källgrupper: Map<string, Source[]>, ämnen: string[]): string[] {
  const källor = [...källgrupper].sort(([a], [b]) => a.localeCompare(b, 'sv'))
  return ämnen
    .map((ämne) => källor.find(([, grupp]) => gruppensAmne(grupp) === ämne)?.[0])
    .filter((namn) => namn !== undefined)
    .slice(0, MAX_FÖRSLAG)
}

export const SENASTE_SOKNINGAR_NYCKEL = 'si_senaste_sokningar'
const MAX_SENASTE = 5

export function läsSenasteSökningar(): string[] {
  try {
    const tolkat = JSON.parse(localStorage.getItem(SENASTE_SOKNINGAR_NYCKEL) ?? '[]')
    return Array.isArray(tolkat)
      ? tolkat.filter((s) => typeof s === 'string').slice(0, MAX_SENASTE)
      : []
  } catch {
    return []
  }
}

function spara(sökningar: string[]): string[] {
  try {
    localStorage.setItem(SENASTE_SOKNINGAR_NYCKEL, JSON.stringify(sökningar))
  } catch {
    // Sökningen fungerar även om webbläsaren inte får spara något.
  }
  return sökningar
}

const samma = (a: string, b: string) => a.toLocaleLowerCase('sv') === b.toLocaleLowerCase('sv')

export const sparaSökning = (sökt: string): string[] =>
  spara([sökt, ...läsSenasteSökningar().filter((s) => !samma(s, sökt))].slice(0, MAX_SENASTE))

/** När någon loggar ut, så att nästa person på enheten inte ser sökningarna. */
export function rensaSökningar(): void {
  try {
    localStorage.removeItem(SENASTE_SOKNINGAR_NYCKEL)
  } catch {
    // Får webbläsaren inte spara något finns det inget att ta bort.
  }
}

export const taBortSökning = (sökt: string): string[] =>
  spara(läsSenasteSökningar().filter((s) => !samma(s, sökt)))
