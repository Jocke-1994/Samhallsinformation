import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { CanonicalEvent } from '../types'

// Startsidan på dator i den nya designen: tre kolumner där bara den i mitten
// byts när man öppnar något.

const svar = vi.hoisted(() => ({
  inloggad: false,
  händelser: [] as unknown[],
  platsens: [] as unknown[],
  platsfel: false,
  dagensFel: false,
  extraKällor: [] as unknown[],
  flaggor: {} as Record<string, boolean>,
  kritiska: [] as unknown[],
  toggleSparad: vi.fn(),
  perÄmne: null as unknown[] | null,
}))
vi.mock('../api/platser', () => ({
  fetchPlatsHandelser: vi.fn(async (platser: string[]) => {
    if (svar.platsfel) throw new Error('nere')
    return platser.map((plats) => ({ plats, lan: null, handelser: svar.platsens }))
  }),
  fetchPlatskatalog: vi.fn(async () => []),
}))
vi.mock('../api/events', () => ({
  fetchEvents: vi.fn(async ({ amne }: { amne?: string } = {}) => {
    const källa = { 'Polis och rätt': 1, 'Väder och natur': 2 }[amne ?? '']
    const events = (svar.händelser as CanonicalEvent[]).filter((e) => !amne || e.sourceId === källa)
    return { events, total: events.length }
  }),
  fetchÄmnenIDag: vi.fn(async () => {
    if (!svar.perÄmne) throw new Error('nere')
    return svar.perÄmne
  }),
  fetchEvent: vi.fn(async () => null),
  fetchHändelserSedan: vi.fn(async () => {
    if (svar.dagensFel) throw new Error('nere')
    return []
  }),
  checkEventLinkStatus: vi.fn(async () => 'alive'),
  logEventShare: vi.fn(),
}))
vi.mock('../api/sources', () => ({
  fetchSources: vi.fn(async () => [
    { id: 1, shortName: 'Polisen', name: 'Polisen', isActive: true, amne: 'Polis och rätt' },
    { id: 2, shortName: 'SMHI', name: 'SMHI', isActive: true, amne: 'Väder och natur' },
    ...svar.extraKällor,
  ]),
  fetchAmnen: vi.fn(async () => ['Polis och rätt', 'Väder och natur']),
}))
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    isLoggedIn: svar.inloggad,
    name: 'Kim',
    roll: 'Användare',
    aktivVy: 'Användare',
    byttVy: vi.fn(),
    logout: vi.fn(),
  }),
}))
vi.mock('../context/FeatureFlagsContext', () => ({ useFlags: () => svar.flaggor }))
vi.mock('../context/SavedEventsContext', () => ({
  useSavedEvents: () => ({
    sparade: new Set(['a']),
    lage: 'klar',
    toggleSparad: svar.toggleSparad,
  }),
}))
vi.mock('../hooks/useSiteSettings', () => ({
  useSiteSettings: () => ({ showLoginButton: true, showRegisterButton: true }),
}))
vi.mock('../hooks/useFoljKallor', () => ({
  useFoljKallor: () => ({
    foljda: new Set([1]),
    foljer: () => true,
    sattFoljer: vi.fn(),
    redo: true,
    sparar: false,
  }),
}))
vi.mock('../hooks/useServerFlode', async (original) => {
  const flöde = () => ({
    events: svar.händelser,
    lage: 'klar',
    harFler: false,
    forsokIgen: vi.fn(),
  })
  return {
    ...(await original<typeof import('../hooks/useServerFlode')>()),
    useMittFlode: flöde,
    useSparatFlode: flöde,
  }
})
vi.mock('../components/ViktigtNu/useViktigtNu', () => ({
  useViktigtNu: () => ({ kritiska: svar.kritiska, övriga: [], dölj: vi.fn(), nu: Date.now() }),
}))

const { default: StartsidaDator } = await import('../components/Dator/StartsidaDator')
const { VALDA_PLATSER_NYCKEL } = await import('../lib/laget')

const NU = new Date(2026, 11, 23, 15, 0)

function händelse(id: string, dag: number, h: number, extra: Partial<CanonicalEvent> = {}) {
  return {
    id,
    title: `Händelse ${id}`,
    content: `Text om ${id}`,
    severity: 'Bra att veta',
    publishedAt: new Date(2026, 11, dag, h).toISOString(),
    sourceId: 1,
    url: `https://kalla.example/${id}`,
    geography: 'Kungälv',
    isNational: false,
    ...extra,
  } as CanonicalEvent
}

const Adress = () => <output data-testid="adress">{useLocation().search}</output>

function rendera(adress = '/') {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={[adress]}>
        <Adress />
        <StartsidaDator />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
}

const mitten = () => within(screen.getByRole('main'))

beforeEach(() => {
  localStorage.clear()
  Object.assign(svar, {
    inloggad: false,
    platsens: [],
    platsfel: false,
    dagensFel: false,
    extraKällor: [],
    kritiska: [],
    perÄmne: [],
    flaggor: { flode_platsfilter: true, flode_ihopslagning: true, flode_sparat: true },
    händelser: [
      händelse('a', 23, 14),
      händelse('b', 23, 12, { sourceId: 2 }),
      händelse('c', 22, 9),
    ],
  })
  svar.toggleSparad.mockClear()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NU)
})

describe('mittkolumnen', () => {
  it('visar dagens händelser och antalet källor', async () => {
    rendera()
    expect(await screen.findByRole('button', { name: /Händelse a/ })).toBeInTheDocument()
    expect(mitten().getByRole('heading', { name: 'I dag i hela landet' })).toBeInTheDocument()
    expect(mitten().getByText('2 av 2 källor')).toBeInTheDocument()
    expect(mitten().getByRole('region', { name: 'I går' })).toHaveTextContent('Händelse c')
  })

  it('visar ett kritiskt larm som röd ruta och inte en gång till i listan', async () => {
    svar.händelser = [händelse('larm', 23, 14, { severity: 'Kritisk' }), händelse('b', 23, 12)]
    rendera()
    expect(
      await screen.findByRole('button', { name: 'Läs mer om Händelse larm' }),
    ).toBeInTheDocument()
    expect(mitten().getAllByText('Händelse larm')).toHaveLength(1)
  })

  it('säger till när dagens larm inte gick att hämta, och visar ändå listan', async () => {
    svar.dagensFel = true
    rendera()
    expect(
      await screen.findByText('Vi kunde inte kontrollera om det finns kritiska larm just nu.'),
    ).toBeInTheDocument()
    expect(mitten().getByRole('button', { name: /Händelse a/ })).toBeInTheDocument()
  })

  it('visar åtta av ett ämnes källor, och resten med ett klick', async () => {
    svar.extraKällor = Array.from({ length: 12 }, (_, i) => ({
      id: 10 + i,
      shortName: `Länsstyrelse ${i + 1}`,
      isActive: true,
      amne: 'Polis och rätt',
    }))
    const user = rendera('/?amne=Polis+och+r%C3%A4tt')
    const knapp = await screen.findByRole('button', { name: 'och 5 till' })
    expect(mitten().queryByRole('link', { name: 'Länsstyrelse 12' })).not.toBeInTheDocument()
    await user.click(knapp)
    expect(mitten().getByRole('link', { name: 'Länsstyrelse 12' })).toBeInTheDocument()
  })

  it('byter bara mitten när en händelse öppnas, och går tillbaka till samma lista', async () => {
    const user = rendera('/?amne=Polis+och+r%C3%A4tt')
    await user.click(await screen.findByRole('button', { name: /Händelse a/ }))

    expect(screen.getByRole('heading', { name: 'Händelse a' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Meny' })).toBeInTheDocument()
    expect(screen.getByRole('complementary')).toBeInTheDocument()
    const tillbaka = screen.getByRole('button', { name: /Tillbaka till Polis och rätt/ })
    expect(tillbaka).toHaveFocus()

    await user.click(tillbaka)
    expect(screen.queryByRole('heading', { name: 'Händelse a' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Polis och rätt' })).toBeInTheDocument()
  })

  it('säger till när en länkad händelse inte finns längre', async () => {
    rendera('/?handelse=borta')
    expect(await screen.findByText('Händelsen finns inte längre.')).toBeInTheDocument()
  })

  it('har kvar kritiska meddelanden när en händelse är öppen', async () => {
    svar.kritiska = [
      {
        id: 'v1',
        niva: 'Kritisk',
        rubrik: 'VMA i Kungälv',
        text: 'Gå inomhus.',
        kalla: 'Sveriges Radio',
        omrade: 'Hela landet',
        lank: 'https://sr.example',
        visasFranUtc: NU.toISOString(),
        visasTillUtc: NU.toISOString(),
      },
    ]
    const user = rendera()
    await user.click(await screen.findByRole('button', { name: /Händelse a/ }))
    expect(screen.getByRole('alert')).toHaveTextContent('VMA i Kungälv')
    expect(screen.getByRole('alert')).toHaveTextContent('Gå inomhus.')
  })
})

describe('menyn och högerkolumnen', () => {
  it('visar ett ämne med dagens antal, och bara det ämnets händelser', async () => {
    svar.perÄmne = [{ amne: 'Väder och natur', antal: 1, senaste: [], helaLandet: null }]
    const user = rendera()
    await user.click(await screen.findByRole('link', { name: /Väder och natur.*1 i dag/ }))
    expect(screen.getByTestId('adress')).toHaveTextContent('amne=V')
    expect(await mitten().findByText('Händelse b')).toBeInTheDocument()
    expect(mitten().queryByText('Händelse a')).not.toBeInTheDocument()
  })

  it('Ämnen visar alla ämnen med antal och det senaste, och leder till ett ämne', async () => {
    svar.perÄmne = [
      {
        amne: 'Polis och rätt',
        antal: 3,
        senaste: ['x', 'y', 'z'].map((id) => händelse(id, 23, 12, { eventType: 'Stöld' })),
        helaLandet: null,
      },
      { amne: 'Väder och natur', antal: 0, senaste: [], helaLandet: null },
    ]
    const user = rendera()
    await user.click(await screen.findByRole('link', { name: 'Ämnen' }))
    expect(mitten().getByRole('heading', { name: 'Ämnen' })).toBeInTheDocument()
    expect(await mitten().findByText('Inget nytt i dag')).toBeInTheDocument()
    const polis = mitten().getByRole('link', { name: /Polis och rätt/ })
    expect(polis).toHaveTextContent('3 i dag')
    expect(polis).toHaveTextContent('Senast 12:00')
    expect(polis).toHaveTextContent('3 händelser: stöld')

    await user.click(polis)
    expect(mitten().getByRole('heading', { name: 'Polis och rätt' })).toBeInTheDocument()
    await user.click(mitten().getByRole('link', { name: /Alla ämnen/ }))
    expect(mitten().getByRole('heading', { name: 'Ämnen' })).toBeInTheDocument()
  })

  it('påstår inte att ett ämne är tomt när antalen inte gick att hämta', async () => {
    svar.perÄmne = null
    rendera('/?vy=amnen')
    expect(await mitten().findByRole('alert')).toHaveTextContent('Vi kunde inte hämta')
    expect(screen.queryByText('Inget nytt i dag')).not.toBeInTheDocument()
  })

  it('visar inga antal när platsens händelser inte gick att hämta', async () => {
    localStorage.setItem(VALDA_PLATSER_NYCKEL, JSON.stringify(['Kungälv']))
    svar.platsfel = true
    rendera()
    expect(await screen.findByRole('button', { name: 'Försök igen' })).toBeInTheDocument()
    expect(screen.queryByText(/källor av/)).not.toBeInTheDocument()
    expect(screen.queryByText(/, \d+ i dag/)).not.toBeInTheDocument()
    expect(screen.queryByText('Kritisk')).not.toBeInTheDocument()
  })

  it('räknar platsens händelser och visar dess källor', async () => {
    localStorage.setItem(VALDA_PLATSER_NYCKEL, JSON.stringify(['Kungälv']))
    svar.platsens = [händelse('a', 23, 14, { severity: 'Viktigt' }), händelse('c', 23, 9)]
    rendera()
    const höger = within(screen.getByRole('complementary'))
    expect(await höger.findByRole('link', { name: 'Polisen' })).toBeInTheDocument()
    expect(höger.getByRole('heading', { name: 'Kungälv i dag' })).toBeInTheDocument()
    expect(höger.getByText('Viktigt').parentElement).toHaveTextContent('1')
  })

  it('visar en äldre varning som gäller överst, och säger inte att inget har hänt', async () => {
    localStorage.setItem(VALDA_PLATSER_NYCKEL, JSON.stringify(['Kungälv']))
    const varning = (id: string, slutar: number) =>
      händelse(id, 21, 9, {
        severity: 'Viktigt',
        gallerTill: new Date(2026, 11, slutar).toISOString(),
      })
    svar.platsens = [varning('gäller', 25)]
    rendera()
    const gäller = await mitten().findByRole('region', { name: 'Gäller fortfarande' })
    expect(gäller).toHaveTextContent(/21 dec.*Händelse gäller/)
    expect(mitten().queryByText('Inget nytt i dag än.')).not.toBeInTheDocument()
  })

  it('visar kontorutan för besökare tills den stängs', async () => {
    const user = rendera()
    expect(screen.queryByRole('link', { name: 'Mitt flöde' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Stäng' }))
    expect(screen.queryByText('Vill du ha ett eget flöde?')).not.toBeInTheDocument()
    expect(localStorage.getItem('si_kontoruta_dold')).not.toBeNull()
  })

  it('ger inloggade Mitt flöde, Sparat och kontomenyn', async () => {
    svar.inloggad = true
    const user = rendera()
    expect(screen.queryByText('Vill du ha ett eget flöde?')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Ditt konto' }))
    expect(screen.getByRole('link', { name: 'Konto och inställningar' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Adminpanel' })).not.toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('button', { name: 'Logga ut' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Sparat' }))
    await user.click(await screen.findByRole('button', { name: 'Ta bort Händelse a från Sparat' }))
    await waitFor(() => expect(svar.toggleSparad).toHaveBeenCalledWith('a'))
  })
})

it('ber en besökare som vill spara att logga in', async () => {
  const user = rendera()
  await user.click(await screen.findByRole('button', { name: /Händelse a/ }))
  await user.click(screen.getByRole('button', { name: 'Spara' }))
  expect(screen.getByText(/Du behöver ett konto/)).toBeInTheDocument()
  expect(svar.toggleSparad).not.toHaveBeenCalled()
})

describe('Sök', () => {
  it('söker från raden högst upp, och tillbaka från en träff leder till sökningen', async () => {
    const user = rendera()
    await user.type(screen.getByRole('searchbox'), 'händelse{Enter}')
    expect(
      await mitten().findByRole('heading', { name: '3 träffar på ”händelse”' }),
    ).toBeInTheDocument()
    expect(mitten().getByText(/Hela landet · senaste 30 dagarna/)).toBeInTheDocument()

    await user.click(mitten().getByRole('button', { name: /Händelse a/ }))
    expect(screen.getByTestId('adress')).toHaveTextContent('&handelse=a')
    await user.click(screen.getByRole('button', { name: /Tillbaka till sökningen/ }))
    await waitFor(() =>
      expect(screen.getByTestId('adress')).toHaveTextContent(/^\?sok=h%C3%A4ndelse$/),
    )
    expect(screen.getByRole('searchbox')).toHaveValue('händelse')
  })

  it('en källa bland träffarna går att följa när man är inloggad', async () => {
    svar.inloggad = true
    rendera('/?sok=polis')
    expect(await mitten().findByRole('link', { name: /Polisen/ })).toHaveAttribute(
      'href',
      '/?shortName=Polisen',
    )
    expect(mitten().getByRole('button', { name: 'Följ Polisen' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })
})
