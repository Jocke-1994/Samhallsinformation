import type { Source } from '../types'

// Flödena i en grupp (källor med samma kortnamn) i visningsordning:
// huvudflödet (Name === ShortName, t.ex. Händelser) först, sedan i namnordning.
export function sorteraFloden(grupp: Source[]): Source[] {
  return [...grupp].sort((a, b) => {
    const ah = a.name === a.shortName ? 0 : 1
    const bh = b.name === b.shortName ? 0 : 1
    return ah - bh || flodesNamn(a).localeCompare(flodesNamn(b), 'sv')
  })
}

// Servern fyller alltid i flodeNamn; källans namn är bara en reserv.
export function flodesNamn(s: Source): string {
  return s.flodeNamn || s.name
}
