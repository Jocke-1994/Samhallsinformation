import { useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  fetchUserSources,
  saveUserSources,
  type SourcePrefUpdate,
  type UserSourcePref,
} from '../api/userSources'
import { useAuth } from '../context/AuthContext'
import { anvandarKallorNyckel } from '../lib/queryNycklar'
import { useAnvandare } from './useAnvandare'

// Följ/sluta följa källor (sidan Alla källor, skiva 4). Samma sparade val som
// Mina källor i profilen: en följd källa är en rad med isActive = true, och
// samma query-cache, så menyn och profilen uppdateras direkt.
export function useFoljKallor() {
  const { isLoggedIn } = useAuth()
  const anvandare = useAnvandare()
  const nyckel = anvandarKallorNyckel(anvandare)
  const queryClient = useQueryClient()

  const { data: prefs = [] } = useQuery({
    queryKey: nyckel,
    queryFn: fetchUserSources,
    enabled: isLoggedIn,
  })

  const foljda = useMemo(
    () => new Set(prefs.filter((p) => p.isActive).map((p) => p.sourceId)),
    [prefs],
  )

  // Cachen skrivs först när servern bekräftat, så ett misslyckat anrop lämnar
  // valen orörda (felet visas av anroparen).
  const mutation = useMutation({
    mutationFn: saveUserSources,
    onSuccess: (_data, variables) => {
      queryClient.setQueryData<UserSourcePref[]>(nyckel, (old = []) => {
        const byId = new Map(old.map((p) => [p.sourceId, p]))
        for (const v of variables) {
          byId.set(v.sourceId, {
            sourceId: v.sourceId,
            shortName: byId.get(v.sourceId)?.shortName ?? '',
            isActive: v.isActive,
            sortOrder: v.sortOrder,
          })
        }
        return Array.from(byId.values())
      })
      // Mitt flöde filtreras på servern efter följda källor.
      void queryClient.invalidateQueries({ queryKey: ['mitt-flode'] })
    },
  })

  /** Följer användaren alla källor i gruppen? */
  function foljer(ids: number[]): boolean {
    return ids.length > 0 && ids.every((id) => foljda.has(id))
  }

  function sattFoljer(ids: number[], folj: boolean) {
    if (mutation.isPending || ids.length === 0) return
    let nasta = foljda.size
    const uppdateringar: SourcePrefUpdate[] = ids.map((sourceId) => {
      const befintlig = prefs.find((p) => p.sourceId === sourceId)
      return {
        sourceId,
        isActive: folj,
        sortOrder: befintlig?.sortOrder ?? (folj ? nasta++ : 0),
      }
    })
    mutation.mutate(uppdateringar)
  }

  return {
    foljer,
    sattFoljer,
    antalFoljda: foljda.size,
    foljda,
    sparar: mutation.isPending,
    fel: mutation.isError,
  }
}
