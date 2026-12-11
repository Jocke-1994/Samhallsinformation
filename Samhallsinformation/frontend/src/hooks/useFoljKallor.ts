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
import { foljerGrupp } from '../lib/amnesMeny'
import type { Source } from '../types'

// Följ/sluta följa källor (sidan Alla källor, skiva 4). Samma sparade val som
// Mina källor i profilen: en följd källa är en rad med isActive = true, och
// samma query-cache, så menyn och profilen uppdateras direkt.
export function useFoljKallor() {
  const { isLoggedIn } = useAuth()
  const anvandare = useAnvandare()
  const nyckel = anvandarKallorNyckel(anvandare)
  const queryClient = useQueryClient()

  const {
    data: prefs = [],
    isPending: valenLaddar,
    isError: valenFel,
  } = useQuery({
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
            shortName:
              byId.get(v.sourceId)?.shortName ??
              queryClient.getQueryData<Source[]>(['sources'])?.find((s) => s.id === v.sourceId)
                ?.shortName ??
              '',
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

  /** Följer användaren gruppen? (se foljerGrupp) */
  function foljer(ids: number[]): boolean {
    return foljerGrupp(ids, foljda)
  }

  // Valen måste vara hämtade innan något sparas: annars skulle en redan följd
  // källa få en ny sortOrder (och hoppa i ordningen i Mina källor).
  const redo = isLoggedIn && !valenLaddar && !valenFel

  function sattFoljer(ids: number[], folj: boolean) {
    if (!redo || mutation.isPending || ids.length === 0) return
    // En ny källa hamnar sist: efter det högsta sortOrder som finns, inte efter
    // antalet följda (ordningen numrerar även källor som inte följs).
    let nasta = prefs.reduce((max, p) => Math.max(max, p.sortOrder + 1), 0)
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
    foljda,
    sattFoljer,
    redo,
    valenLaddar: isLoggedIn && valenLaddar,
    valenFel: isLoggedIn && valenFel,
    sparar: mutation.isPending,
    fel: mutation.isError,
    aterstall: mutation.reset,
  }
}
