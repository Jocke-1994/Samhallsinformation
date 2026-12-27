import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'

// Logga in och sidorna runt om i den nya designen: egen ram på mobil och dator,
// och samma ram som tidigare när flaggan ny_design är av.

const läge = vi.hoisted(() => ({ nyDesign: true, login: vi.fn() }))
vi.mock('../context/ThemeContext', () => ({ useTheme: () => ({ nyDesign: läge.nyDesign }) }))
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ isLoggedIn: false, login: läge.login, loginWithGoogle: vi.fn() }),
}))

const { default: LoginPage } = await import('../pages/LoginPage')
const { default: ForgotPasswordPage } = await import('../pages/ForgotPasswordPage')
const { default: ResetPasswordPage } = await import('../pages/ResetPasswordPage')
const { default: VerifyEmailPage } = await import('../pages/VerifyEmailPage')

const skärm = (mobil: boolean) =>
  vi.stubGlobal('matchMedia', () => ({
    matches: mobil,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))

function rendera(...adresser: string[]) {
  return render(
    <MemoryRouter initialEntries={adresser}>
      <Routes>
        <Route path="/" element={<p>Startsidan</p>} />
        <Route path="/profil" element={<p>Profilsidan</p>} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  läge.nyDesign = true
  läge.login.mockReset()
  skärm(true)
})
afterEach(() => {
  vi.unstubAllGlobals()
  window.history.replaceState(null, '')
})

describe('Logga in på mobil', () => {
  it('har rubrik och en tillbakapil som går till sidan innan', async () => {
    window.history.replaceState({ idx: 1 }, '')
    rendera('/profil', '/login')
    expect(screen.getByRole('heading', { name: 'Logga in' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tillbaka' })).not.toHaveFocus()

    await userEvent.click(screen.getByRole('button', { name: 'Tillbaka' }))
    expect(screen.getByText('Profilsidan')).toBeInTheDocument()
  })

  it('tillbakapilen går till startsidan när det inte finns någon sida innan', async () => {
    rendera('/login')
    await userEvent.click(screen.getByRole('button', { name: 'Tillbaka' }))
    expect(screen.getByText('Startsidan')).toBeInTheDocument()
  })

  it('loggar in med det som står i fälten och går till redirect', async () => {
    läge.login.mockResolvedValue(undefined)
    rendera('/login?redirect=/profil')
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('E-post'), 'anna@epost.se')
    await user.type(screen.getByLabelText('Lösenord'), 'hemligt123')
    await user.click(screen.getByRole('button', { name: 'Logga in' }))

    expect(läge.login).toHaveBeenCalledWith('anna@epost.se', 'hemligt123')
    expect(await screen.findByText('Profilsidan')).toBeInTheDocument()
  })

  it('nätverksfel visas på svenska, serverns egen text visas som den är', async () => {
    läge.login.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    läge.login.mockRejectedValueOnce(new Error('Fel e-post eller lösenord'))
    rendera('/login')
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('E-post'), 'anna@epost.se')
    await user.type(screen.getByLabelText('Lösenord'), 'hemligt123')

    await user.click(screen.getByRole('button', { name: 'Logga in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Det gick inte att logga in.')

    await user.click(screen.getByRole('button', { name: 'Logga in' }))
    expect(await screen.findByText('Fel e-post eller lösenord')).toBeInTheDocument()
  })

  it('länken till Skapa konto tar med hela adressen man ska tillbaka till', () => {
    rendera(`/login?redirect=${encodeURIComponent('/?amne=Polis&kalla=1')}`)
    expect(screen.getByRole('link', { name: 'Skapa ett här' })).toHaveAttribute(
      'href',
      '/register?redirect=%2F%3Famne%3DPolis%26kalla%3D1',
    )
  })
})

describe('Logga in på dator', () => {
  it('har en egen sida med namnet överst och utan tillbakapil', () => {
    skärm(false)
    rendera('/login')
    expect(screen.getByRole('link', { name: 'Samhällsinformation' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('heading', { name: 'Logga in' })).toBeInTheDocument()
    expect(screen.getByText(/är ingen myndighet/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Tillbaka' })).not.toBeInTheDocument()
  })
})

describe('Sidorna runt om', () => {
  it('Glömt lösenordet har tillbakapil, sidorna från ett mejl har det inte', () => {
    const { unmount } = rendera('/forgot-password')
    expect(screen.getByRole('heading', { name: 'Glömt lösenordet' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tillbaka' })).toBeInTheDocument()
    unmount()

    for (const [adress, rubrik] of [
      ['/reset-password?token=abc', 'Välj nytt lösenord'],
      ['/reset-password', 'Välj nytt lösenord'],
      ['/verify-email', 'Bekräfta e-postadress'],
    ]) {
      const sida = rendera(adress)
      expect(screen.getByRole('heading', { name: rubrik })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Tillbaka' })).not.toBeInTheDocument()
      sida.unmount()
    }
  })
})

describe('Gamla designen', () => {
  it('ser ut som tidigare när flaggan är av', () => {
    läge.nyDesign = false
    rendera('/login')
    expect(screen.getByText('Samhällsinfo')).toBeInTheDocument()
    expect(screen.getByText('Logga in på ditt konto')).toBeInTheDocument()
    expect(screen.getByText(/opartisk myndighetsinformation/)).toBeInTheDocument()
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
    expect(screen.queryByText(/är ingen myndighet/)).not.toBeInTheDocument()
  })
})
