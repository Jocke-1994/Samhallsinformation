import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchPlatsHandelser } from '../api/platser'
import { dagensLäge, type Platsstatus } from '../lib/laget'
import { tidslinjensHändelser } from '../lib/tidslinje'
import type { CanonicalEvent } from '../types'

/**
 * Läget i dag och tidslinjen under det, för hela landet eller de valda
 * platserna. `platsstatus` skiljer "inget har hänt" från "vi vet inte".
 */
export function useDagensLäge(händelser: CanonicalEvent[], platser: string[], nu: number) {
  const nyckel = [...platser].sort().join(',')
  const harPlatser = platser.length > 0
  // Samma nyckel som Platsfilter, så att svaret delas.
  const { data, isError, refetch } = useQuery({
    queryKey: ['platser-handelser', nyckel],
    queryFn: () => fetchPlatsHandelser(platser),
    enabled: harPlatser,
  })

  const resultat = useMemo(() => {
    const platsernas = harPlatser ? (data?.flatMap((s) => s.handelser) ?? []) : null
    const läge = dagensLäge(händelser, platsernas, new Date(nu))
    return { läge, tidslinje: tidslinjensHändelser(händelser, platsernas, läge) }
  }, [händelser, data, harPlatser, nu])

  const platsstatus: Platsstatus = !harPlatser || data ? 'klar' : isError ? 'fel' : 'laddar'

  return { ...resultat, platsstatus, försökIgen: () => void refetch() }
}
