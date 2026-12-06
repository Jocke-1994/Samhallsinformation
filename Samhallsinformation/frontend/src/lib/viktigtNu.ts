import type { ViktigtNuAktivt, ViktigtNuMeddelande, ViktigtNuNiva } from '../api/viktigtNu'

// Färger per nivå, samma som flödets nivåpiller.
export const NIVA_STIL: Record<ViktigtNuNiva, { kort: string; pill: string }> = {
  Kritisk: {
    kort: 'bg-red-50 border-red-200 dark:bg-red-950/40 dark:border-red-900',
    pill: 'bg-red-100 text-red-700 dark:bg-red-900/60 dark:text-red-200',
  },
  Viktigt: {
    kort: 'bg-amber-50 border-amber-200 dark:bg-amber-950/40 dark:border-amber-900',
    pill: 'bg-amber-100 text-amber-700 dark:bg-amber-900/60 dark:text-amber-200',
  },
  'Bra att veta': {
    kort: 'bg-sky-50 border-sky-200 dark:bg-sky-950/40 dark:border-sky-900',
    pill: 'bg-sky-100 text-sky-700 dark:bg-sky-900/60 dark:text-sky-200',
  },
}

export const VIKTIGT_NU_QUERY_KEY = ['viktigt-nu'] as const

// Dolda meddelanden sparas i webbläsaren, för besökare som inloggade. Varje
// post har tiden den doldes; gamla poster rensas efter 90 dagar så listan inte
// växer för evigt. (Att rensa mot det som visas just nu fungerar inte: ett
// meddelande som flyttas till Kommande skulle då dyka upp igen.)
const DOLDA_NYCKEL = 'si_viktigt_nu_dolda'
const DOLD_MAX_ÅLDER_MS = 90 * 24 * 60 * 60_000

interface DoldPost {
  n: string
  t: number
}

function läsPoster(nu: number): DoldPost[] {
  try {
    const rå: unknown = JSON.parse(localStorage.getItem(DOLDA_NYCKEL) ?? '[]')
    if (!Array.isArray(rå)) return []
    return rå.flatMap((x): DoldPost[] => {
      if (typeof x === 'string') return [{ n: x, t: nu }]
      if (x && typeof x.n === 'string' && typeof x.t === 'number') return [{ n: x.n, t: x.t }]
      return []
    })
  } catch {
    return []
  }
}

export function läsDolda(nu = Date.now()): string[] {
  return läsPoster(nu).map((p) => p.n)
}

// Lägger till en dold nyckel och rensar poster äldre än 90 dagar.
export function läggTillDold(nyckel: string, nu = Date.now()): string[] {
  const kvar = läsPoster(nu).filter((p) => p.n !== nyckel && nu - p.t < DOLD_MAX_ÅLDER_MS)
  const poster = [...kvar, { n: nyckel, t: nu }]
  try {
    localStorage.setItem(DOLDA_NYCKEL, JSON.stringify(poster))
  } catch {
    /* privat läge: döljs bara för sidvisningen */
  }
  return poster.map((p) => p.n)
}

// Texten är ett ordagrant citat från källan (beslut 2026-12-06). Ett par
// citattecken som omsluter hela texten (och följt med vid kopieringen) tas
// bort; gränssnittet sätter egna. Finns andra citattecken inuti hör de till
// källans text, och då rörs inget. Apostrofer (' ’) räknas inte, de är vanliga
// i löptext. Samma regel som backend (ViktigtNuController.UtanCitattecken).
const CITAT_PAR: [string, string][] = [
  ['"', '"'],
  ['\u201D', '\u201D'],
  ['\u201C', '\u201D'],
  ['\u201C', '\u201C'],
  ['\u201E', '\u201C'],
  ['\u201E', '\u201D'],
  ['\u00AB', '\u00BB'],
  ['\u00BB', '\u00AB'],
  ['\u00BB', '\u00BB'],
  ['\u2039', '\u203A'],
]
const ANDRA_CITATTECKEN = /["\u201D\u201C\u201E\u00AB\u00BB\u2039\u203A]/
const SKILJETECKEN = '.!?'
// Samma som backend: blanktecken (även NEL, U+0085), BOM och osynliga tecken
// som följer med vid kopiering från webb och PDF, i båda ändar.
const trimma = (s: string) =>
  s.replace(/^[\s\u0085\u200B-\u200F\u2060\u00AD]+|[\s\u0085\u200B-\u200F\u2060\u00AD]+$/g, '')

export function utanCitattecken(text: string): string {
  let t = trimma(text)
  while (t.length >= 2) {
    // En punkt direkt efter det stängande citattecknet ("”Gå inomhus”.") flyttas
    // in, så att citatet blir helt. ? och ! flyttas inte: de kan ändra vad källan sade.
    let efter = ''
    let kropp = t
    if (
      kropp.length >= 3 &&
      kropp.at(-1) === '.' &&
      CITAT_PAR.some(([, stäng]) => kropp.at(-2) === stäng)
    ) {
      efter = kropp.at(-1)!
      kropp = kropp.slice(0, -1)
    }
    const inre = kropp.slice(1, -1)
    const par = CITAT_PAR.some(([öppna, stäng]) => kropp.startsWith(öppna) && kropp.endsWith(stäng))
    if (!par || ANDRA_CITATTECKEN.test(inre)) break
    const ny = trimma(inre)
    if (efter && ny && SKILJETECKEN.includes(ny.at(-1)!)) {
      // Samma tecken två gånger: ett räcker. Olika tecken lämnas orörda.
      if (ny.at(-1) !== efter) break
      efter = ''
    }
    t = efter && ny ? ny + efter : ny
  }
  return t
}

// Citattecknen runt texten väljs så att de inte finns i källans text, så att
// det syns var citatet börjar och slutar: ”…”, annars »…«, annars „…“.
const OMSLUTANDE: [string, string][] = [
  ['\u201D', '\u201D'],
  ['\u00BB', '\u00BB'],
  ['\u201E', '\u201C'],
]
export function citat(text: string): string {
  const t = utanCitattecken(text)
  const [öppna, stäng] =
    OMSLUTANDE.find(([ö, s]) => !t.includes(ö) && !t.includes(s)) ?? OMSLUTANDE[0]
  return `${öppna}${t}${stäng}`
}

// Ett dolt meddelande kopplas till id + senaste ändring: ändrar admin texten
// visas det igen.
export function doldNyckel(m: Pick<ViktigtNuMeddelande, 'id' | 'updatedAt'>): string {
  return `${m.id}:${m.updatedAt}`
}

// Servern skickar bara pågående meddelanden, men svaret kan vara några minuter
// gammalt (eller sista lyckade hämtningen om servern inte svarar). Ett
// meddelande som gått ut ska ändå försvinna i tid. slutMs räknas från när
// svaret kom och serverns tid kvar, så en enhet vars klocka går fel (före
// eller efter) varken döljer ett pågående Kritisk-meddelande eller visar ett
// utgånget.
export function pågår(m: ViktigtNuAktivt, nu: number): boolean {
  return nu < m.slutMs
}

// Kritisk går aldrig att dölja, och visas i det röda fältet överst i stället
// för i listan.
export function delaUpp(
  meddelanden: ViktigtNuMeddelande[],
  dolda: string[],
): { kritiska: ViktigtNuMeddelande[]; övriga: ViktigtNuMeddelande[] } {
  return {
    kritiska: meddelanden.filter((m) => m.niva === 'Kritisk'),
    övriga: meddelanden.filter((m) => m.niva !== 'Kritisk' && !dolda.includes(doldNyckel(m))),
  }
}

// Bara http(s)-länkar renderas som länk; servern kräver redan https, det här
// är ett skyddsnät om något annat skulle slinka igenom.
export function säkerLänk(lank: string): string | null {
  try {
    const url = new URL(lank)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null
  } catch {
    return null
  }
}

// Samma regel som backend (ViktigtNuController.ArKallLank): https, ett riktigt
// värdnamn med punkt, inga mellanslag eller kontrolltecken och inget
// användarnamn/lösenord i adressen.
export function ärKällänk(lank: string): boolean {
  if (/[\s\p{Cc}]/u.test(lank)) return false
  try {
    const url = new URL(lank)
    return url.protocol === 'https:' && url.hostname.includes('.') && !url.username && !url.password
  } catch {
    return false
  }
}

export function formatKortDatum(iso: string): string {
  return new Date(iso).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short' })
}

// Klockslag i dag, annars datum och klockslag: ett Kritisk-meddelande kan
// gälla i flera dagar.
export function formatUtfärdat(iso: string, nu: number): string {
  const d = new Date(iso)
  const klocka = d.toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' })
  if (d.toDateString() === new Date(nu).toDateString()) return klocka
  return `${d.toLocaleDateString('sv-SE', { day: 'numeric', month: 'short' })} ${klocka}`
}
