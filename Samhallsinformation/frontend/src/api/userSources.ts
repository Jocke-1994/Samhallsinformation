import { adminFetch } from './adminFetch'
import { felFranSvar } from './hamta'

export interface UserSourcePref {
  sourceId: number
  shortName: string
  isActive: boolean
  sortOrder: number
  // Användaren har själv bockat ur flödet (sätts av servern).
  bortvaltFlode?: boolean
}

export interface SourcePrefUpdate {
  sourceId: number
  isActive: boolean
  sortOrder: number
}

export async function fetchUserSources(): Promise<UserSourcePref[]> {
  const res = await adminFetch('/api/user/sources')
  if (!res.ok) throw await felFranSvar(res, 'fetchUserSources')
  return res.json()
}

export async function saveUserSources(updates: SourcePrefUpdate[]): Promise<void> {
  const res = await adminFetch('/api/user/sources', {
    method: 'PUT',
    body: JSON.stringify(updates),
  })
  if (!res.ok) throw await felFranSvar(res, 'saveUserSources')
}

// Slår av eller på ETT flöde i en grupp man följer (t.ex. Polisen Nyheter),
// utan att resten av gruppen följer med. Att börja följa en grupp görs med
// saveUserSources, som ger alla flöden.
export async function sattFlode(sourceId: number, isActive: boolean): Promise<void> {
  const res = await adminFetch(`/api/user/sources/${sourceId}/flode`, {
    method: 'PUT',
    body: JSON.stringify({ isActive }),
  })
  if (!res.ok) throw await felFranSvar(res, 'sattFlode')
}
