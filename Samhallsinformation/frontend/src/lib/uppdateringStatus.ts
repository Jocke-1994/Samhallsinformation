import type { Uppdatering } from '../api/uppdateringar'
import type { LoggPost } from '../api/activityLog'

// Var en uppdatering hör hemma i adminlistan. "Schemalagd" = väntar på sin
// lanseringstid (inte publicerad än, men har en tid). Utkast = varken eller.
export type UppdateringKategori = 'schemalagd' | 'publicerad' | 'utkast'

export function kategori(u: Uppdatering): UppdateringKategori {
  if (u.publicerad) return 'publicerad'
  return u.schemalagdPubliceringUtc ? 'schemalagd' : 'utkast'
}

/** Kommande (närmast först), sedan publicerade (nyast först), sedan utkast (nyast först). */
export function sorteraFörLista(lista: Uppdatering[]): {
  kommande: Uppdatering[]
  publicerade: Uppdatering[]
  utkast: Uppdatering[]
} {
  const tid = (s: string | null | undefined) => (s ? new Date(s).getTime() : 0)
  return {
    kommande: lista
      .filter((u) => kategori(u) === 'schemalagd')
      .sort((a, b) => tid(a.schemalagdPubliceringUtc) - tid(b.schemalagdPubliceringUtc)),
    publicerade: lista
      .filter((u) => kategori(u) === 'publicerad')
      .sort((a, b) => tid(b.datum) - tid(a.datum)),
    utkast: lista
      .filter((u) => kategori(u) === 'utkast')
      .sort((a, b) => tid(b.datum) - tid(a.datum)),
  }
}

export interface PushSkickad {
  tid: string
  enheter: number | null
}

// Både admins utskick ("N mottagare (Titel)") och det automatiska vid lansering
// skriver uppdateringens titel inom parentes i detaljen. Rubriken skiljer
// "Ny version"-pushen från annonseringens "Kommer …".
export function senastePushFör(u: Uppdatering, logg: LoggPost[]): PushSkickad | null {
  const slut = `(${u.titel.trim()})`
  const träff = logg
    .filter(
      (r) =>
        r.typ === 'Push' &&
        !r.ångrad &&
        r.rubrik.includes('Ny version') &&
        r.detalj.trim().endsWith(slut),
    )
    .sort((a, b) => new Date(b.tid).getTime() - new Date(a.tid).getTime())[0]
  if (!träff) return null
  const antal = /^(\d+)\s+mottagare/.exec(träff.detalj.trim())
  return { tid: träff.tid, enheter: antal ? Number(antal[1]) : null }
}

const KORT_DATUM: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }
const KLOCKA: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' }

/** "20 dec 08:00" */
export function datumOchTid(iso: string): string {
  const d = new Date(iso)
  return `${d.toLocaleDateString('sv-SE', KORT_DATUM).replace('.', '')} ${d.toLocaleTimeString('sv-SE', KLOCKA)}`
}

/** Längsta text i en Ny version-push, så att den får plats i en notis. */
export const PUSH_MAX_TECKEN = 120

export const PUSH_LOGG_NYCKEL = ['admin-push-logg'] as const
