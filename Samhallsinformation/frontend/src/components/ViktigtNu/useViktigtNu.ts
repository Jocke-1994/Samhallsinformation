import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchViktigtNu } from '../../api/viktigtNu'
import { useFlags } from '../../context/FeatureFlagsContext'
import { VIKTIGT_NU_QUERY_KEY, delaUpp, läsDolda, sparaDolda } from '../../lib/viktigtNu'

// Delad hämtning för det röda fältet (App) och listan i flödet. Samma
// queryKey, så det blir ett anrop. Ingen hämtning alls när flaggan är av.
export function useViktigtNu() {
  const flaggor = useFlags()
  const på = flaggor.viktigt_nu
  const { data = [] } = useQuery({
    queryKey: VIKTIGT_NU_QUERY_KEY,
    queryFn: fetchViktigtNu,
    enabled: på,
    staleTime: 60_000,
    // Ett nytt Kritisk-meddelande ska synas utan omladdning.
    refetchInterval: 2 * 60_000,
  })
  const [dolda, setDolda] = useState<string[]>(läsDolda)

  const meddelanden = på ? data : []
  const { kritiska, övriga } = delaUpp(meddelanden, dolda)

  function dölj(id: string) {
    const nya = [...dolda, id]
    setDolda(nya)
    sparaDolda(
      nya,
      meddelanden.map((m) => m.id),
    )
  }

  return { kritiska, övriga, dölj }
}
