import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

// Skiva 3: flaggan meny_amnen byter sidomenyns källista mot ämnesmenyn.
// Av: samma lista som i dag (en knapp per källa).

const flaggor: Record<string, boolean> = { meny_amnen: false }
vi.mock('../context/FeatureFlagsContext', () => ({ useFlags: () => flaggor }))
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    isLoggedIn: false,
    roll: 'Användare',
    aktivVy: 'Användare',
    name: null,
    email: null,
    logout: vi.fn(),
    byttVy: vi.fn(),
  }),
}))
vi.mock('../context/ThemeContext', () => ({
  useTheme: () => ({ theme: 'light', setTheme: vi.fn() }),
}))
vi.mock('../hooks/useSiteSettings', () => ({
  useSiteSettings: () => ({ showLoginButton: false, showRegisterButton: false }),
}))
vi.mock('../components/Feedback/FeedbackButton', () => ({ FeedbackModal: () => null }))
vi.mock('../api/sources', () => ({
  fetchSources: async () => [
    { id: 1, name: 'Polisen', shortName: 'Polisen', isActive: true, amne: 'Polis och rätt' },
    { id: 2, name: 'SMHI', shortName: 'SMHI', isActive: true, amne: 'Väder och natur' },
  ],
  fetchAmnen: async () => ['Polis och rätt', 'Väder och natur'],
}))

const { default: Sidebar } = await import('../components/Sidebar/Sidebar')

function rendera() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <Sidebar
          selectedShortName={null}
          onSelectSource={vi.fn()}
          viewMode="Allt"
          onSelectViewMode={vi.fn()}
          isOpen
          onClose={vi.fn()}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Sidomenyn med och utan meny_amnen', () => {
  it('flaggan av: en knapp per källa, inga ämnen eller sökfält', async () => {
    flaggor.meny_amnen = false
    rendera()
    expect(await screen.findByRole('button', { name: 'Polisen' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'SMHI' })).toBeInTheDocument()
    expect(screen.queryByRole('searchbox')).toBeNull()
    expect(screen.queryByText('Ämnen')).toBeNull()
  })

  it('flaggan på: ämnen med sökfält, källorna under sina ämnen', async () => {
    flaggor.meny_amnen = true
    rendera()
    expect(await screen.findByRole('button', { name: /Polis och rätt/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Väder och natur/ })).toBeInTheDocument()
    expect(screen.getByRole('searchbox', { name: 'Sök källa eller ämne' })).toBeInTheDocument()
    // Hopfällda tills man väljer ett ämne.
    expect(screen.queryByRole('button', { name: 'Polisen' })).toBeNull()
  })

  it('alla_kallor på: länk till sidan Alla källor med antalet källor', async () => {
    flaggor.meny_amnen = true
    flaggor.alla_kallor = true
    rendera()
    expect(
      await screen.findByRole('link', { name: 'Bläddra bland alla 2 källor' }),
    ).toHaveAttribute('href', '/kallor')
    flaggor.alla_kallor = false
  })

  it('alla_kallor av: ingen länk', async () => {
    flaggor.meny_amnen = true
    flaggor.alla_kallor = false
    rendera()
    await screen.findByRole('button', { name: /Polis och rätt/ })
    expect(screen.queryByRole('link', { name: /Bläddra bland alla/ })).toBeNull()
  })
})
