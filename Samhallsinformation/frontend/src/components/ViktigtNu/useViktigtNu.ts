import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchViktigtNu } from '../../api/viktigtNu'
import { useAuth } from '../../context/AuthContext'
import { useFlags } from '../../context/FeatureFlagsContext'
import { useNu } from '../../hooks/useNu'
import {
  VIKTIGT_NU_QUERY_KEY,
  delaUpp,
  doldNyckel,
  läsDolda,
  pågår,
  sparaDolda,
} from '../../lib/viktigtNu'

// Delad hämtning för det röda fältet (App) och listan i flödet. Samma
// queryKey, så det blir ett anrop. Ingen hämtning alls när flaggan är av.
// Inloggningen ingår i nyckeln: med flaggan i läget "bara admin" beror svaret
// på vem som frågar.
export function useViktigtNu() {
  const flaggor = useFlags()
  const { isLoggedIn } = useAuth()
  const nu = useNu(30_000)
  const på = flaggor.viktigt_nu
  const { data = [] } = useQuery({
    queryKey: [...VIKTIGT_NU_QUERY_KEY, isLoggedIn],
    queryFn: fetchViktigtNu,
    enabled: på,
    staleTime: 60_000,
    // Ett nytt Kritisk-meddelande ska synas utan omladdning.
    refetchInterval: 2 * 60_000,
  })
  const [dolda, setDolda] = useState<string[]>(läsDolda)

  const meddelanden = på ? data.filter((m) => pågår(m, nu)) : []
  const { kritiska, övriga } = delaUpp(meddelanden, dolda)

  function dölj(id: string) {
    const m = meddelanden.find((x) => x.id === id)
    if (!m) return
    const nya = [...dolda, doldNyckel(m)]
    setDolda(nya)
    sparaDolda(nya, meddelanden.map(doldNyckel))
  }

  return { kritiska, övriga, dölj, nu }
}
