import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import type { ViktigtNuAktivt, ViktigtNuMeddelande } from '../api/viktigtNu'

// Just nu: listan överst i flödet, det röda fältet för Kritisk och
// att dolda meddelanden sparas i webbläsaren.

const flaggor = { viktigt_nu: true }
const hämta = vi.fn<() => Promise<ViktigtNuAktivt[]>>()

vi.mock('../context/FeatureFlagsContext', () => ({ useFlags: () => flaggor }))
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ isLoggedIn: false }) }))
vi.mock('../api/viktigtNu', () => ({ fetchViktigtNu: () => hämta() }))

const { default: KritiskLarm } = await import('../components/ViktigtNu/KritiskLarm')
const { default: ViktigtNuSektion } = await import('../components/ViktigtNu/ViktigtNuSektion')
const { useViktigtNu } = await import('../components/ViktigtNu/useViktigtNu')
const {
  citat,
  delaUpp,
  doldNyckel,
  formatUtfärdat,
  läggTillDold,
  läsDolda,
  pågår,
  säkerLänk,
  utanCitattecken,
} = await import('../lib/viktigtNu')

function meddelande(id: string, niva: ViktigtNuMeddelande['niva'], rubrik = id): ViktigtNuAktivt {
  const kvar = 7 * 24 * 60 * 60
  return {
    id,
    niva,
    rubrik,
    text: `Text för ${rubrik}`,
    kalla: 'MSB',
    omrade: 'Hela landet',
    lank: 'https://www.krisinformation.se/x',
    visasFranUtc: new Date(Date.now() - 60 * 60_000).toISOString(),
    visasTillUtc: new Date(Date.now() + 7 * 24 * 60 * 60_000).toISOString(),
    updatedAt: '2026-12-06T07:00:00Z',
    sekunderKvar: kvar,
    slutMs: Date.now() + kvar * 1000,
  }
}

// Samma villkor som i NewsFeed: sektionen monteras bara när det finns något.
function Flöde({ vy }: { vy: 'mobil' | 'dator' }) {
  const { övriga, dölj } = useViktigtNu()
  return övriga.length > 0 ? <ViktigtNuSektion vy={vy} övriga={övriga} onDölj={dölj} /> : null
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
      ['b', 'k'].map((id) => doldNyckel(meddelande(id, 'Viktigt'))),
    )
    // Kritisk går inte att dölja, även om id:t råkar ligga bland de dolda.
    expect(kritiska.map((m) => m.id)).toEqual(['k'])
    expect(övriga.map((m) => m.id)).toEqual(['v'])
  })

  it('ett dolt meddelande visas igen när det ändrats', () => {
    const gammal = meddelande('v', 'Viktigt')
    const ändrad = { ...gammal, updatedAt: '2026-12-07T07:00:00Z' }
    expect(delaUpp([gammal], [doldNyckel(gammal)]).övriga).toEqual([])
    expect(delaUpp([ändrad], [doldNyckel(gammal)]).övriga).toEqual([ändrad])
  })

  it('räknar sluttiden från serverns tid kvar, inte enhetens klocka', () => {
    // Enhetens klocka 4 timmar före: visasTillUtc ser passerad ut, men servern
    // sa 3 timmar kvar när svaret kom.
    const mottaget = Date.now()
    const m: ViktigtNuAktivt = {
      ...meddelande('k', 'Kritisk'),
      visasTillUtc: new Date(mottaget - 60 * 60_000).toISOString(),
      sekunderKvar: 3 * 3600,
      slutMs: mottaget + 3 * 3600 * 1000,
    }
    expect(pågår(m, mottaget)).toBe(true)
    expect(pågår(m, m.slutMs)).toBe(false)
  })

  it('visar datum när ett meddelande inte utfärdades i dag', () => {
    const nu = new Date('2026-12-09T09:00:00').getTime()
    expect(formatUtfärdat(new Date('2026-12-09T08:15:00').toISOString(), nu)).toBe('08:15')
    expect(formatUtfärdat(new Date('2026-12-07T14:30:00').toISOString(), nu)).toBe('7 dec. 14:30')
  })

  it('behåller dolda nycklar även när meddelandet inte visas just nu, men rensar gamla', () => {
    const dag = 24 * 60 * 60_000
    const nu = Date.now()
    läggTillDold('gammal', nu - 100 * dag)
    läggTillDold('kommande', nu - 5 * dag)
    expect(läggTillDold('ny', nu)).toEqual(['kommande', 'ny'])
    expect(läsDolda(nu)).toEqual(['kommande', 'ny'])
  })

  it('tål trasig data i localStorage', () => {
    localStorage.setItem('si_viktigt_nu_dolda', '{inte json')
    expect(läsDolda()).toEqual([])
    localStorage.setItem('si_viktigt_nu_dolda', JSON.stringify([1, 'a', null]))
    expect(läsDolda()).toEqual(['a'])
  })

  it('visar texten som citat utan dubbla citattecken', () => {
    expect(citat('Gå inomhus.')).toBe('”Gå inomhus.”')
    expect(citat('  "Gå inomhus."  ')).toBe('”Gå inomhus.”')
    expect(utanCitattecken('«Gå inomhus.»')).toBe('Gå inomhus.')
    expect(utanCitattecken('»Gå inomhus»')).toBe('Gå inomhus')
    expect(utanCitattecken('“Gå inomhus.“')).toBe('Gå inomhus.')
    expect(utanCitattecken('\u200B”Gå inomhus.”\u200E')).toBe('Gå inomhus.')
    expect(utanCitattecken('”Gå inomhus och stäng fönster”.')).toBe(
      '”Gå inomhus och stäng fönster”.',
    )
    expect(utanCitattecken('"Gå inomhus.”')).toBe('Gå inomhus.')
  })

  it('använder »…» runt citatet när källans text har egna ”…”', () => {
    expect(citat('Läget är ”allvarligt”')).toBe('»Läget är ”allvarligt”»')
    expect(citat('A ”b” »c» „d“')).toBe('A ”b” »c» „d“')
    expect(citat('Läget är ”allvarligt”, se »Krisinformation»')).toBe(
      '„Läget är ”allvarligt”, se »Krisinformation»“',
    )
    expect(citat('Gå inomhus.')).toBe('”Gå inomhus.”')
  })

  it('låter citattecken som hör till källans text stå kvar', () => {
    for (const text of [
      'Myndigheten kallar läget "allvarligt"',
      '"Gå inomhus", säger MSB.',
      '"A" och "B"',
      "'90-talets regler gäller.",
      "'90-talets regler gäller enligt Lars'",
      '‘90-talets regler gäller enligt Lars’',
      '”Skolorna är stängda”?',
      '’Gå inomhus.’',
      '»Gå inomhus« och «stäng»',
      '”Varning, gå inomhus.”!',
    ])
      expect(utanCitattecken(text)).toBe(text)
  })

  it('godtar bara http(s)-länkar', () => {
    expect(säkerLänk('https://msb.se/a')).toBe('https://msb.se/a')
    expect(säkerLänk('javascript:alert(1)')).toBeNull()
    expect(säkerLänk('inte en länk')).toBeNull()
  })
})

describe('Just nu i flödet', () => {
  it('visar meddelandena med länk till källan på dator', async () => {
    hämta.mockResolvedValue([meddelande('v', 'Viktigt', 'SE-Alert tas i bruk')])
    visa(<Flöde vy="dator" />)

    expect(await screen.findByRole('region', { name: 'Just nu' })).toBeInTheDocument()
    expect(screen.getByText('SE-Alert tas i bruk')).toBeInTheDocument()
    expect(screen.getByText('”Text för SE-Alert tas i bruk”')).toBeInTheDocument()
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
    expect(screen.queryByRole('region', { name: 'Just nu' })).not.toBeInTheDocument()
  })

  it('på mobil öppnar raden ett ark som Esc stänger', async () => {
    hämta.mockResolvedValue([
      meddelande('a', 'Viktigt', 'Första'),
      meddelande('b', 'Viktigt', 'Andra'),
    ])
    visa(<Flöde vy="mobil" />)

    const rad = await screen.findByRole('button', { name: 'Just nu, 2 meddelanden. Öppna' })
    fireEvent.click(rad)
    const ark = screen.getByRole('dialog', { name: 'Just nu' })
    expect(ark).toHaveTextContent('Andra')
    expect(screen.getByRole('button', { name: 'Stäng' })).toHaveFocus()

    // Att dölja ett meddelande i arket håller kvar fokus i arket.
    fireEvent.click(screen.getByRole('button', { name: 'Dölj meddelandet Första' }))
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
    expect(screen.getByRole('region', { name: 'Just nu' })).not.toHaveTextContent('VMA Göteborg')
  })
})

describe('många meddelanden på dator', () => {
  it('visar de tre första och resten bakom en knapp', async () => {
    hämta.mockResolvedValue(
      ['a', 'b', 'c', 'd', 'e'].map((id) => meddelande(id, 'Viktigt', `Rubrik ${id}`)),
    )
    visa(<Flöde vy="dator" />)

    expect(await screen.findByText('Rubrik c')).toBeInTheDocument()
    expect(screen.queryByText('Rubrik d')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Visa 2 till' }))
    expect(screen.getByText('Rubrik e')).toBeInTheDocument()
  })
})

describe('arket på mobil', () => {
  it('stängs när sista meddelandet döljs och öppnar sig inte av sig självt igen', async () => {
    hämta.mockResolvedValue([meddelande('a', 'Viktigt', 'Första')])
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={qc}>
        <Flöde vy="mobil" />
      </QueryClientProvider>,
    )

    fireEvent.click(await screen.findByRole('button', { name: /Just nu, 1 meddelande/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Dölj meddelandet Första' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    hämta.mockResolvedValue([
      meddelande('a', 'Viktigt', 'Första'),
      meddelande('b', 'Viktigt', 'Nytt'),
    ])
    await qc.refetchQueries()
    expect(await screen.findByRole('button', { name: /Just nu, 1 meddelande/ })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
