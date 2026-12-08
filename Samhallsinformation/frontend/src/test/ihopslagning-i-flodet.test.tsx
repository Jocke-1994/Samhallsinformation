import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { CanonicalEvent, EventsResponse, Source } from '../types'

// Skiva 5 i flödet: med flode_ihopslagning blir småhändelser en rad med
// "Visa alla N". Utan flaggan och i Sparat är allt som förut.

const flaggor = vi.hoisted(() => ({
  flode_ihopslagning: true,
  flode_sparat: true,
  flode_amnen: true,
  flode_olasta_badge: false,
}))
const sparadeMock = vi.hoisted(() => ({ ids: new Set<string>() }))

vi.mock('../api/events')
vi.mock('../api/savedEvents')
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ isLoggedIn: true, email: 'a@b.se', accessToken: 't' }),
}))
vi.mock('../context/FeatureFlagsContext', () => ({ useFlags: () => flaggor }))
vi.mock('react-router', () => ({
  useNavigate: () => vi.fn(),
  useSearchParams: () => [new URLSearchParams()],
  useLocation: () => ({ key: 'default' }),
}))
vi.mock('../components/common/MobilTopBar', () => ({ default: () => null }))
vi.mock('../components/ViktigtNu/useViktigtNu', () => ({
  useViktigtNu: () => ({ övriga: [], dölj: vi.fn() }),
}))
vi.mock('../components/NewsFeed/NewsItem', () => ({
  default: ({ event }: { event: CanonicalEvent }) => <li data-testid="handelse">{event.title}</li>,
}))
vi.mock('../context/SavedEventsContext', () => ({
  useSavedEvents: () => ({
    sparade: sparadeMock.ids,
    lage: 'klar',
    forsokIgen: vi.fn(),
    toggleSparad: vi.fn(),
  }),
}))

import * as eventsApi from '../api/events'
import * as savedApi from '../api/savedEvents'
import NewsFeed from '../components/NewsFeed/NewsFeed'

const api = vi.mocked(eventsApi)
const sparatApi = vi.mocked(savedApi)

function ev(id: string, klocka: string, over: Partial<CanonicalEvent> = {}): CanonicalEvent {
  return {
    id,
    sourceId: 1,
    title: `Händelse ${id}`,
    content: 'x',
    publishedAt: `2026-12-08T${klocka}:00`,
    url: 'https://x.se',
    geography: 'Göteborg',
    severity: 'Bra att veta',
    isNational: false,
    ...over,
  }
}

function sida(events: CanonicalEvent[]): EventsResponse {
  return { total: events.length, page: 1, pageSize: 50, events, hasMore: false, totalExakt: true }
}

const KALLOR = [
  { id: 1, name: 'Polisen', shortName: 'Polisen', isActive: true, amne: 'Polis och rätt' },
  { id: 2, name: 'SMHI', shortName: 'SMHI', isActive: true, amne: 'Väder och natur' },
] as unknown as Source[]

const SMÅ = [
  ev('a', '09:05'),
  ev('v', '09:00', { sourceId: 2, severity: 'Viktigt', title: 'Halka' }),
  ev('b', '08:40'),
  ev('c', '08:15'),
]

function rendera(viewMode: 'Allt' | 'Mitt' = 'Allt') {
  const klient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={klient}>
      <NewsFeed
        shortName={null}
        sources={KALLOR}
        viewMode={viewMode}
        onViewModeChange={vi.fn()}
        onOpenSidebar={vi.fn()}
      />
    </QueryClientProvider>,
  )
}

const synliga = () => screen.queryAllByTestId('handelse').map((e) => e.textContent)

beforeEach(() => {
  flaggor.flode_ihopslagning = true
  sparadeMock.ids = new Set()
  localStorage.clear()
  api.fetchEvents.mockReset().mockResolvedValue(sida(SMÅ))
  api.fetchMittFlode.mockReset().mockResolvedValue(sida(SMÅ))
  sparatApi.fetchSparadeHandelser.mockReset().mockResolvedValue(sida(SMÅ))
})

describe('ihopslagning i flödet', () => {
  it('visar en rad med antal, ort, källa, ämne och tidsspann; Viktigt står kvar för sig', async () => {
    rendera()
    const grupp = await screen.findByTestId('handelsegrupp')
    expect(within(grupp).getByText('3 händelser i Göteborg')).toBeInTheDocument()
    expect(within(grupp).getByText('Polisen')).toBeInTheDocument()
    expect(within(grupp).getByText('· Polis och rätt')).toBeInTheDocument()
    expect(within(grupp).getByText('08:15–09:05')).toBeInTheDocument()
    expect(synliga()).toEqual(['Halka'])
  })

  it('Visa alla fäller ut händelserna oförändrade, Dölj fäller ihop', async () => {
    const user = userEvent.setup()
    rendera()
    const knapp = await screen.findByRole('button', { name: 'Visa alla 3' })
    expect(knapp).toHaveAttribute('aria-expanded', 'false')
    await user.click(knapp)
    expect(knapp).toHaveAttribute('aria-expanded', 'true')
    expect(
      within(screen.getByTestId('handelsegrupp'))
        .getAllByTestId('handelse')
        .map((e) => e.textContent),
    ).toEqual(['Händelse a', 'Händelse b', 'Händelse c'])
    await user.click(screen.getByRole('button', { name: 'Dölj' }))
    expect(synliga()).toEqual(['Halka'])
  })

  it('räknarna i allvarsfiltret räknar fortfarande händelser, inte rader', async () => {
    rendera()
    await screen.findByTestId('handelsegrupp')
    expect(screen.getByRole('button', { name: /Bra att veta\s*3/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Alla\s*4/ })).toBeInTheDocument()
  })

  it('gäller även Mitt flöde', async () => {
    rendera('Mitt')
    expect(await screen.findByTestId('handelsegrupp')).toBeInTheDocument()
  })

  it('inte i Sparat', async () => {
    sparadeMock.ids = new Set(['a', 'b', 'c', 'v'])
    const user = userEvent.setup()
    rendera('Mitt')
    await screen.findByTestId('handelsegrupp')
    await user.click(screen.getByRole('button', { name: 'Sparat' }))
    await screen.findByText('Händelse a')
    expect(screen.queryByTestId('handelsegrupp')).not.toBeInTheDocument()
    expect(synliga()).toEqual(['Händelse a', 'Halka', 'Händelse b', 'Händelse c'])
  })

  it('utan flaggan: varje händelse för sig, som förut', async () => {
    flaggor.flode_ihopslagning = false
    rendera()
    await screen.findByText('Händelse a')
    expect(screen.queryByTestId('handelsegrupp')).not.toBeInTheDocument()
    expect(synliga()).toEqual(['Händelse a', 'Halka', 'Händelse b', 'Händelse c'])
  })
})
