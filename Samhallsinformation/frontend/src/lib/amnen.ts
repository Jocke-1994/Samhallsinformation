import type { ÄmneIDag } from '../api/events'
import type { CanonicalEvent } from '../types'
import { platserText } from './datorvy'
import { slåIhop } from './ihopslagning'
import { TRAFIKÄMNE } from './laget'
import { gruppText } from './tidslinje'

// Sidan Ämnen i den nya designen (flaggan ny_design): texterna på korten.

// På mobil står två kort bredvid varandra, och där får inte hela namnen plats.
const KORTA_NAMN: Record<string, string> = {
  'Polis och rätt': 'Polis',
  'Kris och beredskap': 'Kris',
  'Väder och natur': 'Väder',
  'Trafik och resor': 'Trafik',
  'Livsmedel och produkter': 'Livsmedel',
  'Kommun och region': 'Kommun',
  Myndighetsnyheter: 'Myndigheter',
}

export const kortÄmnesnamn = (ämne: string) => KORTA_NAMN[ämne] ?? ämne

/** Källans typ ("Stöld") eller en rubrik som är lika kort ("Nedfallet träd"). */
function kortEtikett(e: CanonicalEvent): string | null {
  const typ = e.eventType?.trim()
  if (typ) return typ
  const titel = e.title.trim()
  return titel.split(/\s+/).length <= 4 ? titel : null
}

/**
 * Dagens händelser på ett par rader. Är den senaste kort räknas flera upp
 * ("Stöld, Trafikkontroll, Brand"), annars visas bara dess rubrik.
 */
export function kortText(senaste: CanonicalEvent[]): string {
  if (senaste.length === 0) return ''
  if (!kortEtikett(senaste[0])) return senaste[0].title
  const etiketter = senaste.map(kortEtikett).filter((t) => t !== null)
  return [...new Set(etiketter)].slice(0, 3).join(', ')
}

/** Den översta raden i ämnets lista: rubriken, eller "3 händelser: stöld, brand". */
export function senasteText(senaste: CanonicalEvent[], slåsIhop: boolean): string {
  if (senaste.length === 0) return ''
  const [första] = slåsIhop ? slåIhop(senaste) : []
  return första?.typ === 'grupp' ? gruppText(första) : senaste[0].title
}

// Källor som inte anger ort på ett sätt som platsfiltret kan läsa. Där betyder tomt
// inte att inget har hänt, och det ska synas.
const VÄDERÄMNE = 'Väder och natur'

/** Trafikverket anger län men inte kommun, så en vald kommun får aldrig någon trafik. */
const saknarLän = (ämne: string, platser: string[]) =>
  ämne === TRAFIKÄMNE && platser.length > 0 && !platser.some((p) => p.endsWith(' län'))

/** SMHI anger områden som "Södra Bottenhavet" och "Delar av Gävleborgs län". */
const saknarOrt = (ämne: string, platser: string[]) => ämne === VÄDERÄMNE && platser.length > 0

/** På kortet, när ämnet inte har något i dag. */
export function tomtKort(ämne: string, platser: string[]): string {
  if (saknarLän(ämne, platser)) return 'Välj ditt län för att se trafiken'
  if (saknarOrt(ämne, platser)) return 'Varningar visas inte per plats än'
  return 'Inget nytt i dag'
}

/** Ovanför ämnets lista, även när den inte är tom: det som saknas för platserna. */
export function platsförbehåll(ämne: string, platser: string[]): string | null {
  if (saknarLän(ämne, platser))
    return 'Trafikverket anger län, inte kommun. Välj ditt län som plats för att se trafiken där.'
  if (saknarOrt(ämne, platser))
    return 'SMHI anger områden, inte kommun, så varningarna visas inte per plats än. Ta bort dina platser för att se alla.'
  return null
}

/** I ämnets lista, när den är tom. */
export const tomLista = (platser: string[]) =>
  platser.length > 0
    ? `Inget för ${platserText(platser)} de senaste 30 dagarna.`
    : 'Inga händelser hittades.'

export const antalPerÄmne = (ämnen: ÄmneIDag[] | undefined): Record<string, number> =>
  Object.fromEntries((ämnen ?? []).map((ä) => [ä.amne, ä.antal]))
