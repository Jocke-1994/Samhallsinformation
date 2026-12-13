import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { AdminSource } from '../types'
import { MOBIL_FRAGA } from '../hooks/useArMobil'

// Källhantering på mobil (under 640 px): kort i stället för tabell. I tabellen
// klipptes källans namn och brytarna bort på en 360 px bred telefon.

vi.mock('../api/sources', () => ({
  fetchAdminSources: vi.fn(),
  fetchAmnen: async () => ['Polis och rätt', 'Myndighetsnyheter'],
  createAdminSource: vi.fn(),
  updateAdminSource: vi.fn(),
  deleteAdminSource: vi.fn(),
  resyncAdminSource: vi.fn(),
}))

const { fetchAdminSources, updateAdminSource } = await import('../api/sources')
const { default: Kallhantering } = await import('../components/Admin/Kallhantering')

const KÄLLA: AdminSource = {
  id: 7,
  name: 'Testkällan',
  shortName: 'TK',
  baseUrl: 'https://kalla.example',
  url: 'https://kalla.example/rss',
  category: 'Nationell',
  type: 0,
  isActive: true,
  isPublished: false,
  eventCount: 12,
  lastFetchedAt: null,
  lastFetchError: null,
  amne: null,
  effektivtAmne: 'Myndighetsnyheter',
  flodeNamn: null,
  effektivtFlodeNamn: 'Händelser',
  flodeExempel: null,
}

const TRASIG: AdminSource = {
  ...KÄLLA,
  id: 8,
  name: 'Trasiga källan',
  url: 'https://trasig.example/rss',
  baseUrl: 'https://trasig.example',
  lastFetchError: 'Timeout efter 30 s',
}

// Kortets rubrik. Namnet finns även i andra delar av sidan (t.ex. listor med val).
const NAMN = 'p.font-semibold'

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
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  render(
    <QueryClientProvider client={queryClient}>
      <Kallhantering />
    </QueryClientProvider>,
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Källhantering på mobil', () => {
  beforeEach(() => {
    vi.mocked(fetchAdminSources).mockReset().mockResolvedValue([KÄLLA, TRASIG])
    vi.mocked(updateAdminSource).mockReset().mockResolvedValue(KÄLLA)
    sättSkärm(true)
  })

  it('visar kort med källans namn och ingen tabell', async () => {
    rendera()
    expect(await screen.findByText('Testkällan', { selector: NAMN })).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('brytarna har synliga etiketter och rätt läge', async () => {
    rendera()
    const kort = (await screen.findByText('Testkällan', { selector: NAMN })).closest(
      'div.rounded-2xl',
    ) as HTMLElement
    expect(within(kort).getByRole('switch', { name: 'Aktiv' })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    expect(within(kort).getByRole('switch', { name: 'Publicerad' })).toHaveAttribute(
      'aria-checked',
      'false',
    )
  })

  it('Aktiv-brytaren skickar bara isActive för rätt källa', async () => {
    rendera()
    const kort = (await screen.findByText('Testkällan', { selector: NAMN })).closest(
      'div.rounded-2xl',
    ) as HTMLElement
    await userEvent.click(within(kort).getByRole('switch', { name: 'Aktiv' }))
    await waitFor(() => expect(updateAdminSource).toHaveBeenCalledTimes(1))
    expect(updateAdminSource).toHaveBeenCalledWith(7, { isActive: false })
  })

  it('källor med hämtningsfel visas först, med felet utskrivet', async () => {
    rendera()
    await screen.findByText('Testkällan', { selector: NAMN })
    const namn = screen
      .getAllByText(/^(Testkällan|Trasiga källan)$/, { selector: NAMN })
      .map((e) => e.textContent)
    expect(namn).toEqual(['Trasiga källan', 'Testkällan'])
    expect(screen.getByText('Fel: Timeout efter 30 s')).toBeInTheDocument()
  })

  it('Redigera öppnar formuläret i kortet', async () => {
    rendera()
    const kort = (await screen.findByText('Testkällan', { selector: NAMN })).closest(
      'div.rounded-2xl',
    ) as HTMLElement
    await userEvent.click(within(kort).getByRole('button', { name: 'Redigera' }))
    expect(await within(kort).findByRole('button', { name: 'Spara' })).toBeInTheDocument()
  })
})

describe('Källhantering på dator', () => {
  it('visar tabellen', async () => {
    vi.mocked(fetchAdminSources).mockReset().mockResolvedValue([KÄLLA])
    sättSkärm(false)
    rendera()
    expect(await screen.findByRole('table')).toBeInTheDocument()
  })
})
