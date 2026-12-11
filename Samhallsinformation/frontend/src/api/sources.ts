import type { Source, AdminSource } from '../types'
import { adminFetch } from './adminFetch'
import { LANG_TIMEOUT_MS, felFranSvar, publikFetch } from './hamta'

const MOCK_AMNEN = [
  'Polis och rätt',
  'Kris och beredskap',
  'Väder och natur',
  'Trafik och resor',
  'Hälsa och vård',
  'Livsmedel och produkter',
  'Kommun och region',
  'Myndighetsnyheter',
]

const MOCK_SOURCES: Source[] = [
  {
    id: 1,
    name: 'Polisen',
    shortName: 'Polisen',
    amne: 'Polis och rätt',
    baseUrl: 'https://polisen.se',
    isActive: true,
    scope: 'nationell',
  },
  {
    id: 5,
    name: 'Krisinformation.se',
    shortName: 'Krisinformation',
    amne: 'Kris och beredskap',
    baseUrl: 'https://krisinformation.se',
    isActive: true,
    scope: 'nationell',
  },
  {
    id: 6,
    name: 'Folkhälsomyndigheten',
    shortName: 'Folkhälsomyndigheten',
    amne: 'Hälsa och vård',
    baseUrl: 'https://folkhalsomyndigheten.se',
    isActive: true,
    scope: 'nationell',
  },
  {
    id: 7,
    name: 'Livsmedelsverket',
    shortName: 'Livsmedelsverket',
    amne: 'Livsmedel och produkter',
    baseUrl: 'https://livsmedelsverket.se',
    isActive: true,
    scope: 'nationell',
  },
  {
    id: 8,
    name: 'Läkemedelsverket',
    shortName: 'Läkemedelsverket',
    amne: 'Hälsa och vård',
    baseUrl: 'https://lakemedelsverket.se',
    isActive: true,
    scope: 'nationell',
  },
  {
    id: 4,
    name: 'Trafikverket',
    shortName: 'Trafikverket',
    amne: 'Trafik och resor',
    baseUrl: 'https://trafikverket.se',
    isActive: true,
    scope: 'nationell',
  },
  {
    id: 2,
    name: 'SMHI',
    shortName: 'SMHI',
    amne: 'Väder och natur',
    baseUrl: 'https://smhi.se',
    isActive: false,
    scope: 'nationell',
  },
  {
    id: 3,
    name: 'MSB',
    shortName: 'MSB',
    amne: 'Myndighetsnyheter',
    baseUrl: 'https://msb.se',
    isActive: false,
    scope: 'nationell',
  },
]

const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true'
export async function fetchSources(): Promise<Source[]> {
  if (USE_MOCK) return MOCK_SOURCES
  const res = await publikFetch(`/api/sources`)
  if (!res.ok) throw await felFranSvar(res, 'fetchSources')
  return res.json()
}

// De fasta ämnena i menyns ordning. Listan ägs av backend (Amnen.Alla);
// MOCK_AMNEN är mocklägets kopia och måste hållas i synk med den.
export async function fetchAmnen(): Promise<string[]> {
  if (USE_MOCK) return MOCK_AMNEN
  const res = await publikFetch('/api/sources/amnen')
  if (!res.ok) throw await felFranSvar(res, 'fetchAmnen')
  return res.json()
}

export async function fetchAdminSources(): Promise<AdminSource[]> {
  const res = await adminFetch('/api/admin/sources')
  if (!res.ok) throw await felFranSvar(res, 'fetchAdminSources')
  return res.json()
}

// Källa-id → ämne för alla källor, även opublicerade (lättare än adminlistan,
// som räknar händelser). Nycklarna kommer som strängar i JSON.
export async function fetchAdminAmnen(): Promise<Record<number, string>> {
  if (USE_MOCK)
    return Object.fromEntries(MOCK_SOURCES.map((s) => [s.id, s.amne ?? 'Myndighetsnyheter']))
  const res = await adminFetch('/api/admin/sources/amnen')
  if (!res.ok) throw await felFranSvar(res, 'fetchAdminAmnen')
  return res.json()
}

export async function createAdminSource(req: {
  name: string
  shortName: string
  baseUrl: string
  url?: string
  category?: string
  type: number
}): Promise<AdminSource> {
  const res = await adminFetch('/api/admin/sources', {
    method: 'POST',
    body: JSON.stringify(req),
  })
  if (!res.ok) throw await felFranSvar(res, 'createAdminSource')
  return res.json()
}

export async function updateAdminSource(
  id: number,
  req: {
    name?: string
    shortName?: string
    url?: string
    category?: string
    amne?: string
    // Tom sträng = tillbaka till härlett namn / ingen exempeltext.
    flodeNamn?: string
    flodeExempel?: string
    isActive?: boolean
    isPublished?: boolean
  },
): Promise<AdminSource> {
  const res = await adminFetch(`/api/admin/sources/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(req),
  })
  if (!res.ok) throw await felFranSvar(res, 'updateAdminSource')
  return res.json()
}

export async function deleteAdminSource(id: number): Promise<void> {
  const res = await adminFetch(`/api/admin/sources/${id}`, { method: 'DELETE' })
  if (!res.ok) {
    // Serverns svenska felmeddelande (t.ex. "Dedikerade källor kan inaktiveras men inte raderas …").
    throw await felFranSvar(res, 'deleteAdminSource')
  }
}

export async function resyncAdminSource(
  id: number,
): Promise<{ inserted: number; updated: number }> {
  const res = await adminFetch(`/api/admin/sources/${id}/resync`, {
    method: 'POST',
    timeoutMs: LANG_TIMEOUT_MS,
  })
  if (!res.ok) {
    throw await felFranSvar(res, 'resyncAdminSource')
  }
  return res.json()
}
