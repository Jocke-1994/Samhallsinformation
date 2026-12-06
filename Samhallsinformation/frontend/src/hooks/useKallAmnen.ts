import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchAdminSources, fetchSources } from '../api/sources'
import type { Source } from '../types'

// Källans ämne per källa-id, för vyer som visar händelser utanför flödet.
// 'publik' läser de publicerade källorna (samma cache som sidomenyn);
// 'admin' läser alla källor, även opublicerade, och kräver Admin-rollen.
export function useKallAmnen(läge: 'publik' | 'admin' = 'publik'): Record<number, string> {
  const publik = useQuery<Source[]>({
    queryKey: ['sources'],
    queryFn: fetchSources,
    enabled: läge === 'publik',
  })
  const admin = useQuery({
    queryKey: ['admin-sources'],
    queryFn: fetchAdminSources,
    enabled: läge === 'admin',
    // Admin-listan räknar alla händelser per källa; här behövs bara ämnena.
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  })
  return useMemo(() => {
    if (läge === 'admin')
      return Object.fromEntries((admin.data ?? []).map((s) => [s.id, s.effektivtAmne]))
    return Object.fromEntries((publik.data ?? []).flatMap((s) => (s.amne ? [[s.id, s.amne]] : [])))
  }, [läge, admin.data, publik.data])
}
