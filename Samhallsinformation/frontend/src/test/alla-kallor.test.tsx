import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { UserSourcePref } from '../api/userSources'

// Skiva 4: sidan Alla källor och Följ (flaggan alla_kallor).

const flaggor: Record<string, boolean> = { alla_kallor: true }
const flaggLage = { laddat: true }
const auth = { isLoggedIn: false, email: null as string | null }
vi.mock('../context/FeatureFlagsContext', () => ({
  useFlags: () => flaggor,
  useFlaggLäge: () => ({ läge: {}, laddat: flaggLage.laddat }),
}))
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
  flaggLage.laddat = true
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

  it('medan flaggorna hämtas visas inte sidan finns inte', () => {
    flaggor.alla_kallor = false
    flaggLage.laddat = false
    rendera()
    expect(screen.queryByText('Sidan finns inte')).toBeNull()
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
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Följ Polisen' })).toHaveAttribute(
        'aria-pressed',
        'true',
      ),
    )
    expect(screen.getByRole('button', { name: 'Följ Polisen' })).toHaveTextContent('Följer ✓')
    expect(screen.getByText('Du följer').textContent).toContain('1')
  })

  it('inloggad: Följer → sluta följa sparar isActive = false', async () => {
    auth.isLoggedIn = true
    auth.email = 'a@b.se'
    vi.mocked(fetchUserSources).mockResolvedValue([pref(3, true)])
    rendera()
    const knapp = await screen.findByRole('button', { name: 'Följ SMHI', pressed: true })
    await userEvent.click(knapp)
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
    await screen.findByRole('button', { name: 'Följ SMHI', pressed: true })
    await userEvent.click(screen.getByRole('checkbox', { name: 'Bara de jag följer' }))
    expect(screen.getByText('SMHI')).toBeInTheDocument()
    expect(screen.queryByText('MSB')).toBeNull()
  })

  it('en grupp där en del följs räknas som följd, som i menyn', async () => {
    auth.isLoggedIn = true
    auth.email = 'a@b.se'
    vi.mocked(fetchUserSources).mockResolvedValue([pref(1, true)])
    rendera()
    const knapp = await screen.findByRole('button', { name: 'Följ Polisen', pressed: true })
    await userEvent.click(knapp)
    await waitFor(() => expect(saveUserSources).toHaveBeenCalledTimes(1))
    expect(
      vi.mocked(saveUserSources).mock.calls[0][0].map((u) => [u.sourceId, u.isActive]),
    ).toEqual([
      [1, false],
      [2, false],
    ])
  })

  it('inloggad: innan valen hämtats sparar Följ ingenting', async () => {
    auth.isLoggedIn = true
    auth.email = 'a@b.se'
    vi.mocked(fetchUserSources).mockReturnValue(new Promise(() => {}))
    rendera()
    const knapp = await screen.findByRole('button', { name: 'Följ SMHI' })
    expect(knapp).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(knapp)
    expect(saveUserSources).not.toHaveBeenCalled()
    expect(screen.queryByText('Du följer')).toBeNull()
  })

  it('inloggad: kan valen inte hämtas visas ett fel och Följ sparar inget', async () => {
    auth.isLoggedIn = true
    auth.email = 'a@b.se'
    vi.mocked(fetchUserSources).mockRejectedValue(new Error('nere'))
    rendera()
    expect(await screen.findByRole('alert')).toHaveTextContent(/Kunde inte hämta vilka källor/)
    await userEvent.click(screen.getByRole('button', { name: 'Följ SMHI' }))
    expect(saveUserSources).not.toHaveBeenCalled()
  })

  it('ny följd källa hamnar sist i ordningen', async () => {
    auth.isLoggedIn = true
    auth.email = 'a@b.se'
    vi.mocked(fetchUserSources).mockResolvedValue([
      { ...pref(3, true), sortOrder: 0 },
      { ...pref(9, false), sortOrder: 7 },
    ])
    rendera()
    await screen.findByRole('button', { name: 'Följ SMHI', pressed: true })
    await userEvent.click(screen.getByRole('button', { name: 'Följ MSB' }))
    await waitFor(() => expect(saveUserSources).toHaveBeenCalledTimes(1))
    expect(vi.mocked(saveUserSources).mock.calls[0][0]).toEqual([
      { sourceId: 4, isActive: true, sortOrder: 8 },
    ])
  })

  it('inloggningsrutan: fokus stannar i rutan, Esc stänger och fokus går tillbaka', async () => {
    rendera()
    const folj = await screen.findByRole('button', { name: 'Följ SMHI' })
    await userEvent.click(folj)
    const ruta = screen.getByRole('dialog', { name: 'Följ SMHI' })
    expect(within(ruta).getByRole('link', { name: 'Logga in' })).toHaveFocus()
    await userEvent.tab()
    await userEvent.tab()
    expect(within(ruta).getByRole('button', { name: 'Inte nu' })).toHaveFocus()
    await userEvent.tab()
    expect(within(ruta).getByRole('link', { name: 'Logga in' })).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(folj).toHaveFocus()
  })

  it('Bara de jag följer: en källa man slutar följa ligger kvar med fokus', async () => {
    auth.isLoggedIn = true
    auth.email = 'a@b.se'
    vi.mocked(fetchUserSources).mockResolvedValue([pref(3, true)])
    rendera()
    await screen.findByRole('button', { name: 'Följ SMHI', pressed: true })
    await userEvent.click(screen.getByRole('checkbox', { name: 'Bara de jag följer' }))
    const knapp = screen.getByRole('button', { name: 'Följ SMHI' })
    await userEvent.click(knapp)
    await waitFor(() => expect(knapp).toHaveAttribute('aria-pressed', 'false'))
    expect(knapp).toBeInTheDocument()
    expect(knapp).toHaveFocus()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Bara de jag följer' }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'Bara de jag följer' }))
    expect(screen.queryByText('SMHI')).toBeNull()
  })
})
