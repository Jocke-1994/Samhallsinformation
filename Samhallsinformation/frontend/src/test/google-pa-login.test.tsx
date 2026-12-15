import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import LoginPage from '../pages/LoginPage'
import OnboardingPage from '../pages/OnboardingPage'
import { AuthMedQuery } from './authMedQuery'

// Riktig AuthContext och riktig routing: guiden får inte kicka ut användaren när
// inloggningen och sidbytet sker samtidigt.
vi.mock('../api/sources', () => ({ fetchSources: async () => [] }))
vi.mock('../lib/googleAuth', () => ({ GOOGLE_CLIENT_ID: 'test' }))

const jwt = (payload: object) => `x.${btoa(JSON.stringify(payload))}.x`
vi.mock('@react-oauth/google', () => ({
  GoogleLogin: ({ onSuccess }: { onSuccess: (svar: { credential: string }) => void }) => (
    <button
      type="button"
      onClick={() => onSuccess({ credential: jwt({ email: 'anna@gmail.com', name: 'Anna' }) })}
    >
      Google
    </button>
  ),
}))

describe('Google-knappen på /login', () => {
  const fetchMock = vi.fn()
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function Historik() {
    return <div data-testid="state">{JSON.stringify(useLocation().state)}</div>
  }

  function rendera(
    start: string | { pathname: string; state: unknown } = '/login?redirect=/profil',
  ) {
    return render(
      <MemoryRouter initialEntries={[start]}>
        <AuthMedQuery>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<OnboardingPage />} />
            <Route path="/profil" element={<p>Profilsidan</p>} />
            <Route path="/" element={<p>Startsidan</p>} />
          </Routes>
          <Historik />
        </AuthMedQuery>
      </MemoryRouter>,
    )
  }
  const svara = (isNewUser: boolean) =>
    fetchMock.mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            accessToken: jwt({ name: 'Anna', exp: Math.floor(Date.now() / 1000) + 900 }),
            refreshToken: 'refresh-1',
            isNewUser,
          }),
          { status: 200 },
        ),
    )

  it('nytt konto: visar guiden från Källor-steget och går sedan till redirect', async () => {
    svara(true)
    rendera()
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Google' }))
    expect(await screen.findByText('Vilka källor vill du följa?')).toBeInTheDocument()
    // Uppgiften är förbrukad, så bakåtknappen kan inte öppna guiden igen.
    await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent('null'))

    await user.click(screen.getByRole('button', { name: 'Nästa' }))
    expect(screen.getByText('anna@gmail.com')).toBeInTheDocument()
    expect(screen.getByText('Ditt konto är klart')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Gå till mitt flöde' }))
    expect(await screen.findByText('Profilsidan')).toBeInTheDocument()
  })

  it('befintligt konto: går direkt till redirect', async () => {
    svara(false)
    rendera()

    await userEvent.setup().click(screen.getByRole('button', { name: 'Google' }))

    expect(await screen.findByText('Profilsidan')).toBeInTheDocument()
  })

  it('kvarliggande historik efter utloggning ger den vanliga registreringen', () => {
    rendera({
      pathname: '/register',
      state: { nyttGoogleKonto: { email: 'anna@gmail.com', name: 'Anna' } },
    })

    expect(screen.getByPlaceholderText('Minst 8 tecken')).toBeInTheDocument()
  })
})
