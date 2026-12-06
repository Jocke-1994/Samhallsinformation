import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import type { ViktigtNuMeddelande } from '../api/viktigtNu'

// Viktigt nu: listan överst i flödet, det röda fältet för Kritisk och
// att dolda meddelanden sparas i webbläsaren.

const flaggor = { viktigt_nu: true }
const hämta = vi.fn<() => Promise<ViktigtNuMeddelande[]>>()

vi.mock('../context/FeatureFlagsContext', () => ({ useFlags: () => flaggor }))
vi.mock('../api/viktigtNu', () => ({ fetchViktigtNu: () => hämta() }))

const { default: KritiskLarm } = await import('../components/ViktigtNu/KritiskLarm')
const { default: ViktigtNuSektion } = await import('../components/ViktigtNu/ViktigtNuSektion')
const { useViktigtNu } = await import('../components/ViktigtNu/useViktigtNu')
const { delaUpp, läsDolda, sparaDolda, säkerLänk } = await import('../lib/viktigtNu')

function meddelande(
  id: string,
  niva: ViktigtNuMeddelande['niva'],
  rubrik = id,
): ViktigtNuMeddelande {
  return {
    id,
    niva,
    rubrik,
    text: `Text för ${rubrik}`,
    kalla: 'MSB',
    omrade: 'Hela landet',
    lank: 'https://www.krisinformation.se/x',
    visasFranUtc: '2026-12-11T07:00:00Z',
    visasTillUtc: '2026-12-18T07:00:00Z',
  }
}

function Flöde({ vy }: { vy: 'mobil' | 'dator' }) {
  const { övriga, dölj } = useViktigtNu()
  return <ViktigtNuSektion vy={vy} övriga={övriga} onDölj={dölj} />
}

function visa(ui: ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
}

beforeEach(() => {
  localStorage.clear()
  hämta.mockReset()
  flaggor.viktigt_nu = true
})

describe('lib/viktigtNu', () => {
  it('lägger Kritisk i det röda fältet och tar bort dolda ur listan', () => {
    const { kritiska, övriga } = delaUpp(
      [meddelande('k', 'Kritisk'), meddelande('v', 'Viktigt'), meddelande('b', 'Bra att veta')],
      ['b', 'k'],
    )
    // Kritisk går inte att dölja, även om id:t råkar ligga bland de dolda.
    expect(kritiska.map((m) => m.id)).toEqual(['k'])
    expect(övriga.map((m) => m.id)).toEqual(['v'])
  })

  it('sparar bara dolda id:n som fortfarande visas', () => {
    sparaDolda(['gammal', 'a'], ['a', 'b'])
    expect(läsDolda()).toEqual(['a'])
  })

  it('tål trasig data i localStorage', () => {
    localStorage.setItem('si_viktigt_nu_dolda', '{inte json')
    expect(läsDolda()).toEqual([])
    localStorage.setItem('si_viktigt_nu_dolda', JSON.stringify([1, 'a', null]))
    expect(läsDolda()).toEqual(['a'])
  })

  it('godtar bara http(s)-länkar', () => {
    expect(säkerLänk('https://msb.se/a')).toBe('https://msb.se/a')
    expect(säkerLänk('javascript:alert(1)')).toBeNull()
    expect(säkerLänk('inte en länk')).toBeNull()
  })
})

describe('Viktigt nu i flödet', () => {
  it('visar meddelandena med länk till källan på dator', async () => {
    hämta.mockResolvedValue([meddelande('v', 'Viktigt', 'SE-Alert tas i bruk')])
    visa(<Flöde vy="dator" />)

    expect(await screen.findByRole('region', { name: 'Viktigt nu' })).toBeInTheDocument()
    expect(screen.getByText('SE-Alert tas i bruk')).toBeInTheDocument()
    const länk = screen.getByRole('link', { name: /Läs mer hos källan/ })
    expect(länk).toHaveAttribute('href', 'https://www.krisinformation.se/x')
    expect(länk).toHaveAttribute('rel', expect.stringContaining('noopener'))
  })

  it('döljer ett meddelande och kommer ihåg det', async () => {
    hämta.mockResolvedValue([
      meddelande('a', 'Viktigt', 'Första'),
      meddelande('b', 'Bra att veta', 'Andra'),
    ])
    const { unmount } = visa(<Flöde vy="dator" />)

    fireEvent.click(await screen.findByRole('button', { name: 'Dölj meddelandet Första' }))
    expect(screen.queryByText('Första')).not.toBeInTheDocument()
    expect(screen.getByText('Andra')).toBeInTheDocument()
    unmount()

    visa(<Flöde vy="dator" />)
    expect(await screen.findByText('Andra')).toBeInTheDocument()
    expect(screen.queryByText('Första')).not.toBeInTheDocument()
  })

  it('visar ingenting när alla är dolda', async () => {
    hämta.mockResolvedValue([meddelande('a', 'Viktigt', 'Första')])
    visa(<Flöde vy="dator" />)

    fireEvent.click(await screen.findByRole('button', { name: 'Dölj meddelandet Första' }))
    expect(screen.queryByRole('region', { name: 'Viktigt nu' })).not.toBeInTheDocument()
  })

  it('på mobil öppnar raden ett ark som Esc stänger', async () => {
    hämta.mockResolvedValue([
      meddelande('a', 'Viktigt', 'Första'),
      meddelande('b', 'Viktigt', 'Andra'),
    ])
    visa(<Flöde vy="mobil" />)

    const rad = await screen.findByRole('button', { name: 'Viktigt nu, 2 meddelanden. Öppna' })
    fireEvent.click(rad)
    const ark = screen.getByRole('dialog', { name: 'Viktigt nu' })
    expect(ark).toHaveTextContent('Andra')
    expect(screen.getByRole('button', { name: 'Stäng' })).toHaveFocus()

    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('hämtar inget när flaggan är av', async () => {
    flaggor.viktigt_nu = false
    hämta.mockResolvedValue([meddelande('a', 'Viktigt', 'Första')])
    visa(
      <>
        <KritiskLarm />
        <Flöde vy="dator" />
      </>,
    )

    await new Promise((r) => setTimeout(r, 20))
    expect(hämta).not.toHaveBeenCalled()
    expect(screen.queryByText('Första')).not.toBeInTheDocument()
  })
})

describe('Kritisk', () => {
  it('visas som larm utan Dölj-knapp och inte i listan', async () => {
    hämta.mockResolvedValue([
      meddelande('k', 'Kritisk', 'VMA Göteborg'),
      meddelande('v', 'Viktigt', 'Vanligt meddelande'),
    ])
    visa(
      <>
        <KritiskLarm />
        <Flöde vy="dator" />
      </>,
    )

    const larm = await screen.findByRole('alert')
    expect(larm).toHaveTextContent('VMA Göteborg')
    expect(larm).toHaveTextContent('Kan inte döljas')
    expect(screen.queryByRole('button', { name: /Dölj meddelandet VMA/ })).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Viktigt nu' })).not.toHaveTextContent('VMA Göteborg')
  })
})
