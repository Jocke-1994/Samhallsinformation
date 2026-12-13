import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { AdminSource } from '../types'
import type { AdminAlertDto } from '../api/alerts'
import type { AdminTicketListItemDto } from '../api/support'

// "Kräver åtgärd" överst på Översikt: okvitterade larm, olästa ärenden och
// aktiva källor med hämtningsfel. Hämtfel får aldrig se ut som "inget att göra".

vi.mock('../api/alerts', () => ({ fetchAdminAlerts: vi.fn(), acknowledgeAdminAlert: vi.fn() }))
vi.mock('../api/sources', () => ({ fetchAdminSources: vi.fn() }))
vi.mock('../api/support', () => ({ fetchAdminTickets: vi.fn() }))

const { fetchAdminAlerts, acknowledgeAdminAlert } = await import('../api/alerts')
const { fetchAdminSources } = await import('../api/sources')
const { fetchAdminTickets } = await import('../api/support')
const { default: KraverAtgard } = await import('../components/Admin/KraverAtgard')

const LARM: AdminAlertDto = {
  id: 'l1',
  ruleId: 'source-failing',
  severity: 'critical',
  title: 'Polisen hämtar inte',
  detail: '3 misslyckade cykler i rad',
  firstRaisedAt: '2026-12-13T08:00:00Z',
  lastSeenAt: '2026-12-13T08:10:00Z',
  occurrenceCount: 3,
  acknowledgedAt: null,
  acknowledgedBy: null,
  resolvedAt: null,
}

const KÄLLA = {
  id: 1,
  name: 'SMHI',
  isActive: true,
  lastFetchError: 'HTTP 503',
} as AdminSource

const ÄRENDE = {
  id: 't1',
  subject: 'Får ingen notis',
  isArchived: false,
  lastUserMessageAt: '2026-12-13T09:00:00Z',
  lastViewedAt: null,
} as AdminTicketListItemDto

function rendera() {
  const onNavigate = vi.fn()
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  render(
    <QueryClientProvider client={queryClient}>
      <KraverAtgard onNavigate={onNavigate} />
    </QueryClientProvider>,
  )
  return { onNavigate }
}

beforeEach(() => {
  vi.mocked(fetchAdminAlerts).mockReset().mockResolvedValue({ open: [], recentlyResolved: [] })
  vi.mocked(fetchAdminSources).mockReset().mockResolvedValue([])
  vi.mocked(fetchAdminTickets).mockReset().mockResolvedValue([])
  vi.mocked(acknowledgeAdminAlert).mockReset()
})

describe('Kräver åtgärd', () => {
  it('inget att hantera: säger det', async () => {
    rendera()
    expect(await screen.findByText('Inget att hantera just nu.')).toBeInTheDocument()
  })

  it('visar larm, olästa ärenden och källor med fel', async () => {
    vi.mocked(fetchAdminAlerts).mockResolvedValue({
      open: [LARM, { ...LARM, id: 'l2', acknowledgedAt: '2026-12-13T08:30:00Z' }],
      recentlyResolved: [],
    })
    vi.mocked(fetchAdminSources).mockResolvedValue([
      KÄLLA,
      { ...KÄLLA, id: 2, name: 'Avstängd', isActive: false },
    ])
    vi.mocked(fetchAdminTickets).mockResolvedValue([ÄRENDE])
    rendera()

    expect(await screen.findByText('Polisen hämtar inte')).toBeInTheDocument()
    expect(screen.getAllByText('Polisen hämtar inte')).toHaveLength(1) // kvitterade visas inte
    expect(screen.getByText('1 oläst ärende')).toBeInTheDocument()
    expect(screen.getByText('SMHI')).toBeInTheDocument()
    expect(screen.queryByText('Avstängd')).not.toBeInTheDocument()
  })

  it('Kvittera skickar larmets id', async () => {
    vi.mocked(fetchAdminAlerts).mockResolvedValue({ open: [LARM], recentlyResolved: [] })
    vi.mocked(acknowledgeAdminAlert).mockResolvedValue(undefined as never)
    rendera()
    await userEvent.click(await screen.findByRole('button', { name: 'Kvittera' }))
    await waitFor(() => expect(acknowledgeAdminAlert).toHaveBeenCalledWith('l1'))
  })

  it('ärenden och källor leder till rätt sida', async () => {
    vi.mocked(fetchAdminSources).mockResolvedValue([KÄLLA])
    vi.mocked(fetchAdminTickets).mockResolvedValue([ÄRENDE])
    const { onNavigate } = rendera()
    await userEvent.click(await screen.findByRole('button', { name: /1 oläst ärende/ }))
    expect(onNavigate).toHaveBeenCalledWith('support-inbox')
    await userEvent.click(screen.getByRole('button', { name: /SMHI/ }))
    expect(onNavigate).toHaveBeenCalledWith('kallor')
  })

  it('hämtfel visas som fel, aldrig som "inget att hantera"', async () => {
    vi.mocked(fetchAdminAlerts).mockRejectedValue(new Error('fetchAdminAlerts: 500'))
    rendera()
    expect(await screen.findByRole('alert')).toHaveTextContent('Kunde inte hämta allt')
    expect(screen.queryByText('Inget att hantera just nu.')).not.toBeInTheDocument()
  })
})
