import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router'

// Bottenmenyn på mobil i den nya designen: syns bara när flaggan ny_design är
// på och bara på sidor med meny, visar Konto för inloggade och Mer för
// besökare, och skickar Läget/Ämnen till startsidan.

const läge = vi.hoisted(() => ({ nyDesign: true, inloggad: true }))
vi.mock('../context/ThemeContext', () => ({ useTheme: () => ({ nyDesign: läge.nyDesign }) }))
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ isLoggedIn: läge.inloggad }) }))

const { default: Bottenmeny } = await import('../components/common/Bottenmeny')
const { visaBottenmeny } = await import('../lib/bottenmeny')

function VisaPlats() {
  const plats = useLocation()
  const val = (plats.state as { bottenmeny?: string } | null)?.bottenmeny ?? ''
  return <output data-testid="plats">{`${plats.pathname}${plats.search} ${val}`.trim()}</output>
}

function rendera(start: string) {
  return render(
    <MemoryRouter initialEntries={[start]}>
      <Bottenmeny />
      <VisaPlats />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  läge.nyDesign = true
  läge.inloggad = true
})

describe('visaBottenmeny', () => {
  it('visas bara med ny design och på sidor med meny', () => {
    expect(visaBottenmeny('/', true)).toBe(true)
    expect(visaBottenmeny('/profil', true)).toBe(true)
    expect(visaBottenmeny('/', false)).toBe(false)
    expect(visaBottenmeny('/login', true)).toBe(true)
    expect(visaBottenmeny('/login', false)).toBe(false)
    expect(visaBottenmeny('/register', true)).toBe(false)
    expect(visaBottenmeny('/reset-password', true)).toBe(false)
    expect(visaBottenmeny('/admin', true)).toBe(false)
  })
})

describe('Bottenmeny', () => {
  it('syns inte när flaggan ny_design är av', () => {
    läge.nyDesign = false
    rendera('/')
    expect(screen.queryByRole('navigation', { name: 'Meny' })).not.toBeInTheDocument()
  })

  it('har Läget, Ämnen och Konto för inloggade, med Läget vald på startsidan', () => {
    rendera('/')
    expect(screen.getByRole('button', { name: 'Läget' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: 'Ämnen' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Konto' })).not.toHaveAttribute('aria-current')
  })

  it('visar Mer i stället för Konto för besökare', () => {
    läge.inloggad = false
    rendera('/')
    expect(screen.getByRole('button', { name: 'Mer' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Konto' })).not.toBeInTheDocument()
  })

  it('markerar Konto på sidorna som hör till kontot', () => {
    rendera('/om')
    expect(screen.getByRole('button', { name: 'Konto' })).toHaveAttribute('aria-current', 'page')
  })

  it('markerar Mer när en besökare ska logga in', () => {
    läge.inloggad = false
    rendera('/login')
    expect(screen.getByRole('button', { name: 'Mer' })).toHaveAttribute('aria-current', 'page')
  })

  it('markerar Ämnen även när ett ämne är öppet', () => {
    rendera('/?amne=Polis')
    expect(screen.getByRole('button', { name: 'Ämnen' })).toHaveAttribute('aria-current', 'page')
  })

  it('markerar Sök, även när en händelse är öppnad därifrån', async () => {
    rendera('/?sok=brand&handelse=a')
    expect(screen.getByRole('button', { name: 'Sök' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: 'Läget' })).not.toHaveAttribute('aria-current')

    await userEvent.click(screen.getByRole('button', { name: 'Sök' }))
    expect(screen.getByTestId('plats')).toHaveTextContent('/?vy=sok sök')
  })

  it('Konto går till profilen, Ämnen och Läget går till startsidan med valet', async () => {
    const user = userEvent.setup()
    rendera('/')

    await user.click(screen.getByRole('button', { name: 'Konto' }))
    expect(screen.getByTestId('plats')).toHaveTextContent('/profil')

    await user.click(screen.getByRole('button', { name: 'Ämnen' }))
    expect(screen.getByTestId('plats')).toHaveTextContent('/?vy=amnen ämnen')
    expect(screen.getByRole('button', { name: 'Ämnen' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: 'Läget' })).not.toHaveAttribute('aria-current')

    await user.click(screen.getByRole('button', { name: 'Läget' }))
    expect(screen.getByTestId('plats')).toHaveTextContent('/ läget')
  })
})
