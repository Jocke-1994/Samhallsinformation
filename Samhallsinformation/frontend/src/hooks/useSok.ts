import { useMemo } from 'react'
import { fetchEvents } from '../api/events'
import { SOK_DAGAR, sökKällor } from '../lib/sok'
import { midnatt, platsnyckel } from './useAmnen'
import { useServerFlode, type ServerFlode } from './useServerFlode'
import type { Source } from '../types'

export interface Sökning {
  flöde: ServerFlode
  källor: { namn: string; grupp: Source[] }[]
}

/**
 * Händelser från de senaste 30 dagarna och källor som matchar. Med valda platser söks
 * de och det som gäller hela landet. Tomt sökord hämtar inget.
 */
export function useSok(
  sökt: string,
  platser: string[],
  källgrupper: Map<string, Source[]>,
  nu: number,
): Sökning {
  const från = midnatt(nu, SOK_DAGAR)
  const flöde = useServerFlode(
    ['events', 'sok', sökt, från, platsnyckel(platser)],
    async (page, pageSize) => {
      const svar = await fetchEvents({
        sokord: sökt,
        platser,
        medHelaLandet: platser.length > 0,
        från,
        page,
        pageSize,
      })
      return { ...svar, hasMore: page * pageSize < svar.total }
    },
    sökt !== '',
  )
  const källor = useMemo(() => sökKällor(källgrupper, sökt), [källgrupper, sökt])
  return { flöde, källor }
}
