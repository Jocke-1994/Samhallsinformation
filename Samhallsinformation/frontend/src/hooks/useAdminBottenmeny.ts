import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchAdminBottenmeny, sparaAdminBottenmeny } from '../api/adminBottenmeny'
import type { AdminSection } from '../lib/adminNavigering'

const NYCKEL = ['admin-bottenmeny'] as const

// Bottenmenyn i adminpanelen, sparad på kontot. Innan svaret kommit (eller om
// det inte gick att läsa) visas standardmenyn, så menyn finns alltid.
export function useAdminBottenmeny() {
  const queryClient = useQueryClient()
  const fråga = useQuery({
    queryKey: NYCKEL,
    queryFn: fetchAdminBottenmeny,
    staleTime: Infinity,
  })
  const mutation = useMutation({
    mutationFn: sparaAdminBottenmeny,
    onSuccess: (sidor) => queryClient.setQueryData(NYCKEL, sidor),
  })

  return {
    sidor: fråga.data,
    sparar: mutation.isPending,
    fel: mutation.error,
    spara: (sidor: AdminSection[] | null, klar: () => void) => {
      mutation.reset()
      mutation.mutate(sidor, { onSuccess: klar })
    },
  }
}
