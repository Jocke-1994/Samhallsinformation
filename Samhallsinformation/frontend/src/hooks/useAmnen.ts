import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchEvents, fetchÄmnenIDag } from '../api/events'
import { fetchAmnen } from '../api/sources'
import { grupperaPerAmne } from '../lib/amnesMeny'
import { TRAFIKÄMNE } from '../lib/laget'
import { useServerFlode, type ServerFlode } from './useServerFlode'
import type { CanonicalEvent, Source } from '../types'

const DAGAR_BAKÅT = 30

function midnatt(nu: number, dagarBakåt = 0): string {
  const dag = new Date(nu)
  dag.setHours(0, 0, 0, 0)
  dag.setDate(dag.getDate() - dagarBakåt)
  return dag.toISOString()
}

const nyckelFör = (platser: string[]) => [...platser].sort().join(',')

/** Ämnen som har någon källa, i menyns ordning. */
export function useAmnenMedKällor(sources: Source[]): string[] {
  const { data: ämnen = [] } = useQuery({
    queryKey: ['amnen'],
    queryFn: fetchAmnen,
    staleTime: Infinity,
  })
  return useMemo(() => {
    const grupper = new Map<string, Source[]>()
    for (const s of sources)
      if (s.isActive) grupper.set(s.shortName, [...(grupper.get(s.shortName) ?? []), s])
    return grupperaPerAmne(grupper, ämnen).map(({ amne }) => amne)
  }, [sources, ämnen])
}

/** Dagens antal och de senaste händelserna per ämne, för hela landet eller platserna. */
export function useAmnenIDag(platser: string[], nu: number, aktiv = true) {
  const från = midnatt(nu)
  return useQuery({
    queryKey: ['events', 'per-amne', från, nyckelFör(platser)],
    queryFn: () => fetchÄmnenIDag(från, midnatt(nu, -1), platser),
    enabled: aktiv,
  })
}

/**
 * Ett ämnes händelser, nyast först. Med valda platser visas platsernas och hela
 * landets de senaste 30 dagarna, och dagens larm oavsett plats. Trafik utan angiven
 * plats är märkt som hela landet men gäller inte det, och tas inte med.
 */
export function useAmnesHändelser(
  ämne: string | null,
  platser: string[],
  larm: CanonicalEvent[],
  ämneFörKälla: Record<number, string | undefined>,
  nu: number,
): ServerFlode {
  const harPlatser = platser.length > 0
  const från = midnatt(nu, DAGAR_BAKÅT)
  const flöde = useServerFlode(
    ['events', 'amne', ämne, harPlatser ? från : null, nyckelFör(platser)],
    async (page, pageSize) => {
      const svar = await fetchEvents({
        amne: ämne!,
        page,
        pageSize,
        ...(harPlatser && {
          platser: ämne === TRAFIKÄMNE ? platser : [...platser, 'Nationellt'],
          från,
        }),
      })
      return { ...svar, hasMore: page * pageSize < svar.total }
    },
    ämne !== null,
  )

  const events = useMemo(() => {
    const ämnets = larm.filter((e) => ämneFörKälla[e.sourceId] === ämne)
    const unika = new Map([...ämnets, ...flöde.events].map((e) => [e.id, e]))
    return [...unika.values()].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
  }, [flöde.events, larm, ämneFörKälla, ämne])

  return { ...flöde, events }
}
