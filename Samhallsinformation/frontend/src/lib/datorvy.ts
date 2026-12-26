import type { CanonicalEvent } from '../types'
import { visarSök } from './bottenmeny'
import { ärAktuell } from './laget'

// Startsidan på dator i den nya designen (flaggan ny_design): vilken lista som
// visas i mittkolumnen. Den står i adressen, så att tillbakaknappen, push-länkar
// och en öppnad händelse ovanpå listan fungerar.

export type Datorvy =
  | { typ: 'alla' }
  | { typ: 'mitt' }
  | { typ: 'sparat' }
  | { typ: 'ämnen' }
  /** Tomt ord är sökningen innan man skrivit något. */
  | { typ: 'sök'; ord: string; helaLandet: boolean }
  | { typ: 'plats'; namn: string }
  | { typ: 'ämne'; namn: string }
  | { typ: 'källa'; namn: string }

/** Skickas med av dagens sidomeny, som finns kvar på bland annat profilen. */
interface Menyval {
  shortName?: string | null
  viewMode?: 'Allt' | 'Mitt'
}

export function läsVy(
  params: URLSearchParams,
  menyval: Menyval | null,
  inloggad: boolean,
): Datorvy {
  if (visarSök(params))
    return {
      typ: 'sök',
      ord: params.get('sok')?.trim() ?? '',
      helaLandet: params.get('omrade') === 'landet',
    }
  const källa = params.get('shortName')
  if (källa) return { typ: 'källa', namn: källa }
  const ämne = params.get('amne')
  if (ämne) return { typ: 'ämne', namn: ämne }
  const plats = params.get('plats')
  if (plats) return { typ: 'plats', namn: plats }
  const vy = params.get('vy')
  if (vy === 'amnen') return { typ: 'ämnen' }
  if (inloggad && vy === 'mitt') return { typ: 'mitt' }
  if (inloggad && vy === 'sparat') return { typ: 'sparat' }
  if (vy) return { typ: 'alla' }
  if (menyval?.shortName) return { typ: 'källa', namn: menyval.shortName }
  if (inloggad && menyval?.viewMode === 'Mitt') return { typ: 'mitt' }
  return { typ: 'alla' }
}

export function vyAdress(vy: Datorvy): string {
  const adress = (nyckel: string, värde: string) => `/?${new URLSearchParams({ [nyckel]: värde })}`
  switch (vy.typ) {
    case 'alla':
      return '/'
    case 'mitt':
    case 'sparat':
      return adress('vy', vy.typ)
    case 'ämnen':
      return adress('vy', 'amnen')
    case 'sök':
      if (!vy.ord) return adress('vy', 'sok')
      return `${adress('sok', vy.ord)}${vy.helaLandet ? '&omrade=landet' : ''}`
    case 'plats':
      return adress('plats', vy.namn)
    case 'ämne':
      return adress('amne', vy.namn)
    case 'källa':
      return adress('shortName', vy.namn)
  }
}

/** Listans namn, i menyn och i länken tillbaka från en händelse. */
export function vyNamn(vy: Datorvy): string {
  switch (vy.typ) {
    case 'alla':
      return 'Alla händelser'
    case 'mitt':
      return 'Mitt flöde'
    case 'sparat':
      return 'Sparat'
    case 'ämnen':
      return 'Ämnen'
    case 'sök':
      return 'sökningen'
    default:
      return vy.namn
  }
}

/** "hela landet", "Kungälv", "Kungälv och Göteborg" eller "dina 4 platser". */
export function platserText(platser: string[]): string {
  if (platser.length === 0) return 'hela landet'
  if (platser.length === 1) return platser[0]
  if (platser.length > 3) return `dina ${platser.length} platser`
  return `${platser.slice(0, -1).join(', ')} och ${platser.at(-1)}`
}

export const stor = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

const ärIDag = (e: CanonicalEvent, nu: Date) =>
  new Date(e.publishedAt).toDateString() === nu.toDateString()

export interface Dagsantal {
  kritisk: number
  viktigt: number
  övrigt: number
}

/**
 * Dagens händelser per nivå. Kritiska larm och meddelanden räknas oavsett plats,
 * så att siffran stämmer med de röda rutorna.
 */
export function dagsantal(
  händelser: CanonicalEvent[],
  kritiska: { id: string }[],
  nu: Date,
): Dagsantal {
  const iDag = händelser.filter((e) => ärAktuell(e, nu))
  const allaKritiska = [...kritiska, ...iDag.filter((e) => e.severity === 'Kritisk')]
  return {
    kritisk: new Set(allaKritiska.map((e) => e.id)).size,
    viktigt: iDag.filter((e) => e.severity === 'Viktigt').length,
    övrigt: iDag.filter((e) => e.severity === 'Bra att veta').length,
  }
}

/**
 * Flödet hämtar de senaste händelserna, inte hela dagen. Är alla från i dag kan
 * det finnas fler, och då är ett antal för dagen fel.
 */
export function täckerHelaDagen(händelser: CanonicalEvent[], hämtade: number, nu: Date): boolean {
  return händelser.length < hämtade || händelser.some((e) => !ärIDag(e, nu))
}
