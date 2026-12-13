import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { FeatureIdeaListItemDto } from '../api/featureIdeas'
import { MOBIL_FRAGA } from '../hooks/useArMobil'

// Funktionsidéer på mobil (under 640 px): kort i stället för tabellen med fem
// kolumner. Prioritering med drag görs bara på dator.

const IDÉ: FeatureIdeaListItemDto = {
  id: '1',
  ideaNumber: 7,
  title: 'Dela en händelse som länk',
  stage: 'byggs',
  priority: 0,
  källaTyp: 'feedback',
  createdAt: '2026-10-01T00:00:00Z',
  updatedAt: '2026-10-01T00:00:00Z',
}

vi.mock('../api/featureIdeas', async () => {
  const faktisk = await vi.importActual<typeof import('../api/featureIdeas')>('../api/featureIdeas')
  return {
    ...faktisk,
    fetchFeatureIdeas: vi.fn().mockResolvedValue([IDÉ]),
    createFeatureIdea: vi.fn(),
    reorderFeatureIdeas: vi.fn(),
  }
})

const { default: FunktionsIdePipeline } = await import('../components/Admin/FunktionsIdePipeline')

function sättSkärm(mobil: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((fråga: string) => ({
      matches: mobil && fråga === MOBIL_FRAGA,
      media: fråga,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  )
}

function rendera() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <FunktionsIdePipeline />
    </QueryClientProvider>,
  )
}

beforeEach(() => sättSkärm(true))
afterEach(() => vi.unstubAllGlobals())

describe('Funktionsidéer på mobil', () => {
  it('visar idén som ett kort med nummer, stadie och källa, utan tabell och utan draghandtag', async () => {
    rendera()
    const kort = await screen.findByRole('button', { name: /Dela en händelse som länk/ })
    expect(kort).toHaveTextContent('#7')
    expect(kort).toHaveTextContent('Feedback')
    expect(kort).toHaveTextContent('%')
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByLabelText('Dra för att prioritera')).toBeNull()
  })

  it('på dator är det fortfarande en tabell med draghandtag', async () => {
    sättSkärm(false)
    rendera()
    expect(await screen.findByRole('table')).toBeInTheDocument()
    expect(await screen.findByLabelText('Dra för att prioritera')).toBeInTheDocument()
  })
})
