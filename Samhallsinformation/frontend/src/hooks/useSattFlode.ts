import { useMutation, useQueryClient } from '@tanstack/react-query'
import { sattFlode, type UserSourcePref } from '../api/userSources'
import type { Source } from '../types'
import { anvandarKallorNyckel } from '../lib/queryNycklar'
import { useAnvandare } from './useAnvandare'

// Bocka i eller ur ETT flöde i en grupp man följer (flaggan flode_val). Samma
// query-cache som useFoljKallor och Mina källor, så Alla källor, profilen och
// menyn visar samma val direkt.
export function useSattFlode() {
  const anvandare = useAnvandare()
  const nyckel = anvandarKallorNyckel(anvandare)
  const queryClient = useQueryClient()

  const mutation = useMutation({
    mutationFn: ({ sourceId, pa }: { sourceId: number; pa: boolean }) => sattFlode(sourceId, pa),
    onSuccess: (_data, { sourceId, pa }) => {
      // Saknas raden (t.ex. ett flöde som publicerats nyss) skapar servern den,
      // så den läggs till här också: annars räknas flödet som av tills valen
      // hämtats om. Servern sätter den riktiga ordningen, se omhämtningen nedan.
      queryClient.setQueryData<UserSourcePref[]>(nyckel, (old = []) => {
        if (old.some((p) => p.sourceId === sourceId))
          return old.map((p) =>
            p.sourceId === sourceId ? { ...p, isActive: pa, bortvaltFlode: !pa } : p,
          )
        const shortName =
          queryClient.getQueryData<Source[]>(['sources'])?.find((s) => s.id === sourceId)
            ?.shortName ?? ''
        const sortOrder = old.reduce((max, p) => Math.max(max, p.sortOrder + 1), 0)
        return [...old, { sourceId, shortName, isActive: pa, sortOrder, bortvaltFlode: !pa }]
      })
      void queryClient.invalidateQueries({ queryKey: nyckel })
      // Mitt flöde filtreras på servern efter följda källor.
      void queryClient.invalidateQueries({ queryKey: ['mitt-flode'] })
    },
  })

  return {
    sattFlode: (sourceId: number, pa: boolean) => {
      if (mutation.isPending) return
      mutation.mutate({ sourceId, pa })
    },
    sparar: mutation.isPending,
    fel: mutation.isError,
    // Tar bort ett gammalt fel när en annan ändring görs.
    aterstall: mutation.reset,
  }
}
