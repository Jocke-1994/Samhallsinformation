import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchHändelserSedan } from '../api/events'
import { fetchPlatsHandelser } from '../api/platser'
import { fetchSources } from '../api/sources'
import { TRAFIKÄMNE, dagensLäge, type Platsstatus } from '../lib/laget'
import { tidslinjensHändelser } from '../lib/tidslinje'
import type { CanonicalEvent, Source } from '../types'

const TOMT = { läge: { kritiska: [], viktiga: [] }, tidslinje: [] }

/**
 * Läget i dag och tidslinjen under det, för hela landet eller de valda
 * platserna. `status` skiljer "inget har hänt" från "vi vet inte".
 *
 * `heltDygn`: utan valda platser räknas viktiga händelser för hela dagen. Annars
 * bara bland `händelser`, som är de senaste i flödet. Larm gäller alltid hela dagen.
 */
export function useDagensLäge(
  händelser: CanonicalEvent[],
  platser: string[],
  nu: number,
  { heltDygn }: { heltDygn: boolean },
) {
  const nyckel = [...platser].sort().join(',')
  const harPlatser = platser.length > 0
  // Samma nyckel som Platsfilter, så att svaret delas.
  const platsernas = useQuery({
    queryKey: ['platser-handelser', nyckel],
    queryFn: () => fetchPlatsHandelser(platser),
    enabled: harPlatser,
  })

  const midnatt = new Date(nu)
  midnatt.setHours(0, 0, 0, 0)
  const från = midnatt.toISOString()
  const nivåer: CanonicalEvent['severity'][] =
    heltDygn && !harPlatser ? ['Kritisk', 'Viktigt'] : ['Kritisk']
  const dagens = useQuery({
    queryKey: ['events', 'sedan', från, nivåer.join()],
    queryFn: () => fetchHändelserSedan(från, nivåer),
  })

  // Källorna avgör vad som är ett larm. Går de inte att hämta räknas allt kritiskt
  // som larm: hellre för många än ett som missas.
  const { data: sources, isPending: väntarPåKällor } = useQuery<Source[]>({
    queryKey: ['sources'],
    queryFn: fetchSources,
  })

  const resultat = useMemo(() => {
    if (väntarPåKällor) return TOMT
    const trafik = new Set(sources?.filter((s) => s.amne === TRAFIKÄMNE).map((s) => s.id))
    const lokala = harPlatser ? (platsernas.data?.flatMap((s) => s.handelser) ?? []) : null
    const alla = [...new Map([...händelser, ...(dagens.data ?? [])].map((e) => [e.id, e])).values()]
    const läge = dagensLäge(alla, lokala, new Date(nu), trafik)
    return { läge, tidslinje: tidslinjensHändelser(händelser, lokala, läge, trafik) }
  }, [händelser, platsernas.data, dagens.data, sources, väntarPåKällor, harPlatser, nu])

  // Bara larmen, för vyer som inte visar platsernas händelser härifrån.
  const larmstatus: Platsstatus =
    dagens.isError && !dagens.data ? 'fel' : väntarPåKällor || !dagens.data ? 'laddar' : 'klar'
  const status: Platsstatus =
    harPlatser && platsernas.isError && !platsernas.data
      ? 'fel'
      : larmstatus === 'klar' && harPlatser && !platsernas.data
        ? 'laddar'
        : larmstatus

  function försökIgen() {
    if (harPlatser && !platsernas.data) void platsernas.refetch()
    if (!dagens.data) void dagens.refetch()
  }

  return { ...resultat, platsstatus: status, larmstatus, försökIgen }
}
