import type { CanonicalEvent } from '../types'

// Ihopslagning av småhändelser i flödet (skiva 5, flaggan flode_ihopslagning).
// Regler bekräftade av ägaren 2026-12-05: minst 3 händelser, bara "Bra att
// veta", samma källa och samma ort, inom en timme. Viktigt och Kritisk slås
// aldrig ihop — de ska synas en och en.
//
// Texterna ändras inte: gruppen visar bara antal, källa, ort och tidsspann, och
// varje händelse finns kvar oförändrad när gruppen fälls ut.

export const MINSTA_GRUPP = 3
export const FÖNSTER_MS = 60 * 60 * 1000

export interface Händelsegrupp {
  typ: 'grupp'
  /** Stabil nyckel: källa, ort och gruppens äldsta händelse (ändras inte när nya kommer in). */
  id: string
  sourceId: number
  geography: string
  /** Nyast först, i flödets ordning. */
  händelser: CanonicalEvent[]
  /** Nyaste händelsens tid (gruppen ligger där den står i flödet). */
  senast: string
  /** Äldsta händelsens tid. */
  tidigast: string
}

export interface EnskildHändelse {
  typ: 'händelse'
  event: CanonicalEvent
}

export type Flödespost = EnskildHändelse | Händelsegrupp

/** Tiden som posten sorteras och dateras efter (datumavdelarna i flödet). */
export function posttid(p: Flödespost): string {
  return p.typ === 'grupp' ? p.senast : p.event.publishedAt
}

export function postId(p: Flödespost): string {
  return p.typ === 'grupp' ? p.id : p.event.id
}

/**
 * Slår ihop småhändelser. Flödets ordning behålls; själva klustringen sorterar
 * en egen kopia, så ordningen från servern spelar ingen roll.
 *
 * För varje källa+ort startar den ÄLDSTA händelsen ett fönster på en timme
 * framåt; händelser inom fönstret (och samma dag) hör till samma kluster, och
 * den första som ligger utanför startar nästa. Att räkna från den äldsta gör
 * grupperna stabila: en ny händelse kan bara bygga på den nyaste änden, aldrig
 * dela om äldre grupper eller byta gruppens id (då skulle en utfälld grupp
 * fällas ihop av sig själv vid omhämtning). Kluster med färre än
 * {@link MINSTA_GRUPP} händelser lämnas som vanliga rader. En grupp hamnar där
 * dess nyaste händelse stod, och de andra försvinner från sina platser.
 *
 * `undanta` är händelser som aldrig slås ihop, t.ex. den som en push-notis
 * pekar på (den ska synas och vara utfälld).
 */
export function slåIhop(
  events: readonly CanonicalEvent[],
  undanta: ReadonlySet<string> = new Set(),
): Flödespost[] {
  const kandidater = events
    .filter((e) => kanSlåsIhop(e, undanta))
    .sort((a, b) => Date.parse(a.publishedAt) - Date.parse(b.publishedAt))

  // Kluster per källa+ort, äldst → nyast. Bara det senaste klustret per nyckel
  // kan växa. aktuellt[0] är klustrets äldsta (fönstrets start).
  const öppna = new Map<string, CanonicalEvent[]>()
  const kluster: CanonicalEvent[][] = []
  for (const e of kandidater) {
    const nyckel = `${e.sourceId}|${e.geography}`
    const aktuellt = öppna.get(nyckel)
    if (aktuellt && inomFönster(aktuellt[0], e)) {
      aktuellt.push(e)
    } else {
      const nytt = [e]
      öppna.set(nyckel, nytt)
      kluster.push(nytt)
    }
  }

  // Händelse-id → gruppen den ingår i (bara kluster som blir grupper).
  const gruppFör = new Map<string, Händelsegrupp>()
  for (const k of kluster) {
    if (k.length < MINSTA_GRUPP) continue
    const äldst = k[0]
    const händelser = [...k].reverse()
    const grupp: Händelsegrupp = {
      typ: 'grupp',
      id: `grupp:${äldst.sourceId}:${äldst.geography}:${äldst.id}`,
      sourceId: äldst.sourceId,
      geography: äldst.geography!,
      händelser,
      senast: händelser[0].publishedAt,
      tidigast: äldst.publishedAt,
    }
    for (const e of k) gruppFör.set(e.id, grupp)
  }

  const ut: Flödespost[] = []
  const placerade = new Set<Händelsegrupp>()
  for (const e of events) {
    const grupp = gruppFör.get(e.id)
    if (!grupp) ut.push({ typ: 'händelse', event: e })
    else if (!placerade.has(grupp)) {
      placerade.add(grupp)
      ut.push(grupp)
    }
    // övriga medlemmar visas inne i gruppen
  }
  return ut
}

function kanSlåsIhop(e: CanonicalEvent, undanta: ReadonlySet<string>): boolean {
  return (
    e.severity === 'Bra att veta' &&
    !!e.geography &&
    e.geography.trim() !== '' &&
    !undanta.has(e.id) &&
    !Number.isNaN(Date.parse(e.publishedAt))
  )
}

/** `e` är lika gammal eller nyare än `start`. Samma dag (lokal tid) krävs, så
 * att en grupp aldrig hamnar under fel datumavdelare i flödet. */
function inomFönster(start: CanonicalEvent, e: CanonicalEvent): boolean {
  const a = new Date(start.publishedAt)
  const b = new Date(e.publishedAt)
  return b.getTime() - a.getTime() <= FÖNSTER_MS && a.toDateString() === b.toDateString()
}
