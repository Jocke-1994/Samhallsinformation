import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { UserSourcePref } from '../api/userSources'

// Skiva 4: sidan Alla källor och Följ (flaggan alla_kallor).

const flaggor: Record<string, boolean> = { alla_kallor: true }
const auth = { isLoggedIn: false, email: null as string | null }
vi.mock('../context/FeatureFlagsContext', () => ({ useFlags: () => flaggor }))
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('../components/Sidebar/Sidebar', () => ({ default: () => null }))
vi.mock('../components/common/MobilTopBar', () => ({ default: () => null }))
vi.mock('../pages/NotFoundPage', () => ({ default: () => <p>Sidan finns inte</p> }))
vi.mock('../api/sources', () => ({
  fetchSources: async () => [
    { id: 1, name: 'Polisen', shortName: 'Polisen', isActive: true, amne: 'Polis och rätt' },
    {
      id: 2,
      name: 'Polisen Efterlysningar',
      shortName: 'Polisen',
      isActive: true,
      amne: 'Polis och rätt',
    },
    { id: 3, name: 'SMHI', shortName: 'SMHI', isActive: true, amne: 'Väder och natur' },
    { id: 4, name: 'MSB', shortName: 'MSB', isActive: true, amne: 'Kris och beredskap' },
    { id: 5, name: 'Avstängd', shortName: 'Avstängd', isActive: false, amne: 'Kris och beredskap' },
  ],
  fetchAmnen: async () => ['Polis och rätt', 'Kris och beredskap', 'Väder och natur'],
}))
vi.mock('../api/userSources', () => ({ fetchUserSources: vi.fn(), saveUserSources: vi.fn() }))

const { fetchUserSources, saveUserSources } = await import('../api/userSources')
const { default: AllaKallorPage } = await import('../pages/AllaKallorPage')

function rendera() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <AllaKallorPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const pref = (sourceId: number, isActive: boolean): UserSourcePref => ({
  sourceId,
  shortName: '',
  isActive,
  sortOrder: 0,
})

beforeEach(() => {
  flaggor.alla_kallor = true
  auth.isLoggedIn = false
  auth.email = null
  vi.mocked(fetchUserSources).mockReset().mockResolvedValue([])
  vi.mocked(saveUserSources).mockReset().mockResolvedValue()
})

describe('Alla källor', () => {
  it('utan flaggan finns sidan inte', () => {
    flaggor.alla_kallor = false
    rendera()
    expect(screen.getByText('Sidan finns inte')).toBeInTheDocument()
  })

  it('visar aktiva källor per ämne i ämnesordning, en per kortnamn', async () => {
    rendera()
    const rubriker = await screen.findAllByRole('heading', { level: 2 })
    expect(rubriker.map((h) => h.textContent)).toEqual([
      'Polis och rätt · 1',
      'Kris och beredskap · 1',
      'Väder och natur · 1',
    ])
    expect(screen.getByText('Även Polisen Efterlysningar')).toBeInTheDocument()
    expect(screen.queryByText('Avstängd')).toBeNull()
    expect(screen.getByText(/3 källor från myndigheter/)).toBeInTheDocument()
  })

  it('ämnesfilter och sökning begränsar listan', async () => {
    rendera()
    await screen.findByText('SMHI')
    await userEvent.click(screen.getByRole('button', { name: 'Kris och beredskap' }))
    expect(screen.getByText('MSB')).toBeInTheDocument()
    expect(screen.queryByText('SMHI')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Alla ämnen' }))
    await userEvent.type(screen.getByRole('searchbox', { name: 'Sök källa' }), 'efterlys')
    expect(screen.getByText('Polisen')).toBeInTheDocument()
    expect(screen.queryByText('MSB')).toBeNull()
  })

  it('besökare: Följ öppnar en ruta om att logga in, inget sparas', async () => {
    rendera()
    await userEvent.click(await screen.findByRole('button', { name: 'Följ SMHI' }))
    const ruta = screen.getByRole('dialog', { name: 'Följ SMHI' })
    expect(within(ruta).getByRole('link', { name: 'Logga in' })).toHaveAttribute(
      'href',
      '/login?redirect=/kallor',
    )
    expect(within(ruta).getByRole('link', { name: 'Skapa konto' })).toHaveAttribute(
      'href',
      '/register?redirect=/kallor',
    )
    await userEvent.click(within(ruta).getByRole('button', { name: 'Inte nu' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(saveUserSources).not.toHaveBeenCalled()
    expect(fetchUserSources).not.toHaveBeenCalled()
  })

  it('inloggad: Följ sparar alla källor i gruppen och knappen visar Följer', async () => {
    auth.isLoggedIn = true
    auth.email = 'a@b.se'
    rendera()
    await userEvent.click(await screen.findByRole('button', { name: 'Följ Polisen' }))
    await waitFor(() => expect(saveUserSources).toHaveBeenCalledTimes(1))
    const sparat = vi.mocked(saveUserSources).mock.calls[0][0]
    expect(sparat.map((u) => [u.sourceId, u.isActive])).toEqual([
      [1, true],
      [2, true],
    ])
    expect(await screen.findByRole('button', { name: 'Sluta följa Polisen' })).toHaveTextContent(
      'Följer ✓',
    )
    expect(screen.getByText('Du följer').textContent).toContain('1')
  })

  it('inloggad: Följer → Sluta följa sparar isActive = false', async () => {
    auth.isLoggedIn = true
    auth.email = 'a@b.se'
    vi.mocked(fetchUserSources).mockResolvedValue([pref(3, true)])
    rendera()
    await userEvent.click(await screen.findByRole('button', { name: 'Sluta följa SMHI' }))
    await waitFor(() => expect(saveUserSources).toHaveBeenCalledTimes(1))
    expect(vi.mocked(saveUserSources).mock.calls[0][0]).toEqual([
      { sourceId: 3, isActive: false, sortOrder: 0 },
    ])
  })

  it('inloggad: Bara de jag följer visar bara följda källor', async () => {
    auth.isLoggedIn = true
    auth.email = 'a@b.se'
    vi.mocked(fetchUserSources).mockResolvedValue([pref(3, true)])
    rendera()
    await screen.findByRole('button', { name: 'Sluta följa SMHI' })
    await userEvent.click(screen.getByRole('checkbox', { name: 'Bara de jag följer' }))
    expect(screen.getByText('SMHI')).toBeInTheDocument()
    expect(screen.queryByText('MSB')).toBeNull()
  })

  it('en grupp där bara en del följs räknas som inte följd', async () => {
    auth.isLoggedIn = true
    auth.email = 'a@b.se'
    vi.mocked(fetchUserSources).mockResolvedValue([pref(1, true)])
    rendera()
    expect(await screen.findByRole('button', { name: 'Följ Polisen' })).toBeInTheDocument()
  })
})
