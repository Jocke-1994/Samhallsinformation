import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation, useSearchParams } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { CanonicalEvent, Source } from '../types'

// Den nya startsidan på mobil: tidslinjen visar allt som inte redan är kort, en
// händelse öppnas på egen sida ovanpå och tillbaka leder till startsidan.

const svar = vi.hoisted(() => ({
  sektioner: [] as { plats: string; lan: null; handelser: unknown[] }[],
  fel: false,
  dagens: [] as unknown[],
  dagensFel: false,
  flaggor: {} as Record<string, boolean>,
  perÄmne: null as unknown[] | null,
  ämnets: [] as unknown[],
  ämnetsTotal: null as number | null,
}))
vi.mock('../api/platser', () => ({
  fetchPlatsHandelser: vi.fn(async () => {
    if (svar.fel) throw new Error('nere')
    return svar.sektioner
  }),
  fetchPlatskatalog: vi.fn(async () => []),
}))
vi.mock('../api/events', () => ({
  fetchÄmnenIDag: vi.fn(async () => {
    if (!svar.perÄmne) throw new Error('nere')
    return svar.perÄmne
  }),
  fetchEvents: vi.fn(async () => ({
    events: svar.ämnets,
    total: svar.ämnetsTotal ?? svar.ämnets.length,
    page: 1,
  })),
  fetchHändelserSedan: vi.fn(async () => {
    if (svar.dagensFel) throw new Error('nere')
    return svar.dagens
  }),
  checkEventLinkStatus: vi.fn(async () => 'alive'),
  logEventShare: vi.fn(),
}))
vi.mock('../api/sources', () => ({
  fetchSources: vi.fn(async () => KÄLLOR),
  fetchAmnen: vi.fn(async () => ['Trafik och resor', 'Väder och natur', 'Kommun och region']),
}))
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ isLoggedIn: false }) }))
vi.mock('../context/FeatureFlagsContext', () => ({ useFlags: () => svar.flaggor }))
vi.mock('../context/SavedEventsContext', () => ({
  useSavedEvents: () => ({ sparade: new Set(), lage: 'klar', toggleSparad: vi.fn() }),
}))
vi.mock('../components/ViktigtNu/useViktigtNu', () => ({
  useViktigtNu: () => ({ övriga: [], dölj: vi.fn() }),
}))
vi.mock('../components/NewsFeed/Platsfilter', () => ({ default: () => <p>Platsfiltret</p> }))

const { fetchEvents, fetchÄmnenIDag } = await import('../api/events')
const { default: StartsidaMobil } = await import('../components/NewsFeed/StartsidaMobil')
const { VALDA_PLATSER_NYCKEL } = await import('../lib/laget')
const { läsSenasteSökningar } = await import('../lib/sok')
const { delaIDagar, gruppText, ingress, platsnamn } = await import('../lib/tidslinje')

const NU = new Date(2026, 11, 23, 15, 0)
const tid = (dag: number, h: number, m = 0) => new Date(2026, 11, dag, h, m)

function händelse(id: string, publicerad: Date, extra: Partial<CanonicalEvent> = {}) {
  return {
    id,
    title: `Händelse ${id}`,
    content: `Text om ${id}`,
    severity: 'Bra att veta',
    publishedAt: publicerad.toISOString(),
    sourceId: 1,
    url: `https://kalla.example/${id}`,
    geography: 'Kungälv',
    isNational: false,
    ...extra,
  } as CanonicalEvent
}

const KÄLLOR = [
  { id: 1, name: 'Polisen', shortName: 'Polisen', amne: null },
  {
    id: 2,
    name: 'Trafikverket',
    shortName: 'Trafikverket',
    amne: 'Trafik och resor',
    isActive: true,
  },
  { id: 3, name: 'SMHI', shortName: 'SMHI', amne: 'Väder och natur', isActive: true },
] as unknown as Source[]

const onÖppnaMeny = vi.fn()

function Sida({
  händelser,
  separat,
}: {
  händelser: CanonicalEvent[]
  separat?: CanonicalEvent | null
}) {
  const [params] = useSearchParams()
  const { search } = useLocation()
  return (
    <>
      <output data-testid="adress">{search}</output>
      <StartsidaMobil
        händelser={händelser}
        sources={KÄLLOR}
        källnamn={{ 1: 'Polisen', 2: 'Trafikverket' }}
        öppnadId={params.get('handelse')}
        öppnadSeparat={{ event: separat, fel: false }}
        onÖppnaMeny={onÖppnaMeny}
      />
    </>
  )
}

function rendera(händelser: CanonicalEvent[], adress = '/', separat?: CanonicalEvent | null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(['sources'], KÄLLOR)
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[adress]}>
        <Sida händelser={händelser} separat={separat} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
}

beforeEach(() => {
  localStorage.clear()
  vi.mocked(fetchEvents).mockClear()
  svar.sektioner = []
  svar.fel = false
  svar.dagens = []
  svar.dagensFel = false
  svar.perÄmne = []
  svar.ämnets = []
  svar.ämnetsTotal = null
  svar.flaggor = { flode_platsfilter: true, flode_ihopslagning: true }
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NU)
})

describe('tidslinjen', () => {
  it('visar inte det som redan är kort, och delar upp resten i dagar', () => {
    rendera([
      händelse('kort', tid(23, 14), { severity: 'Viktigt' }),
      händelse('nu', tid(23, 12)),
      händelse('igår', tid(22, 18), { severity: 'Viktigt' }),
      händelse('äldre', tid(20, 9)),
    ])
    expect(screen.getAllByText('Händelse kort')).toHaveLength(1)
    const iDag = screen.getByRole('region', { name: 'I dag' })
    expect(within(iDag).getByRole('heading', { name: 'Mer från i dag' })).toBeInTheDocument()
    expect(within(iDag).getByText('Händelse nu')).toBeInTheDocument()
    expect(within(iDag).queryByText('Händelse kort')).not.toBeInTheDocument()
    const iGår = screen.getByRole('region', { name: 'I går' })
    expect(within(iGår).getByRole('button', { name: /Viktigt ·\s*Polisen/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '20 december' })).toBeInTheDocument()
  })

  it('heter "Från i dag" en lugn dag', () => {
    rendera([händelse('a', tid(23, 12))])
    expect(screen.getByRole('heading', { name: 'Från i dag' })).toBeInTheDocument()
  })

  it('med valda platser visas platsernas och hela landets händelser, inte andra orters', async () => {
    localStorage.setItem(VALDA_PLATSER_NYCKEL, JSON.stringify(['Kungälv']))
    svar.sektioner = [{ plats: 'Kungälv', lan: null, handelser: [händelse('lokal', tid(23, 11))] }]
    rendera([
      händelse('malmö', tid(23, 12), { geography: 'Malmö' }),
      händelse('riket', tid(23, 10), { geography: null, isNational: true }),
    ])
    expect(await screen.findByText('Händelse lokal')).toBeInTheDocument()
    expect(screen.getByText('Händelse riket')).toBeInTheDocument()
    expect(screen.queryByText('Händelse malmö')).not.toBeInTheDocument()
  })

  it('påstår inte att det är lugnt när platserna inte gick att hämta', async () => {
    localStorage.setItem(VALDA_PLATSER_NYCKEL, JSON.stringify(['Kungälv']))
    svar.fel = true
    rendera([])
    expect(
      await screen.findByRole('heading', { name: 'Vi kunde inte hämta läget för dina platser' }),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Inga/)).not.toBeInTheDocument()
  })

  it('en ihopslagen rad fälls ut och visar händelserna', async () => {
    const user = rendera([
      händelse('a', tid(23, 12, 50), { eventType: 'Stöld' }),
      händelse('b', tid(23, 12, 40), { eventType: 'Stöld' }),
      händelse('c', tid(23, 12, 30), { eventType: 'Stöld' }),
    ])
    expect(screen.queryByText('Händelse a')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /3 händelser: stöld/ }))
    expect(screen.getByText('Händelse a')).toBeInTheDocument()
    expect(screen.getByText('Händelse c')).toBeInTheDocument()
  })
})

describe('larm', () => {
  const trafik = (id: string, extra: Partial<CanonicalEvent> = {}) =>
    händelse(id, tid(23, 13), {
      severity: 'Kritisk',
      sourceId: 2,
      title: 'Olycka',
      geography: 'Skåne E6',
      ...extra,
    })

  it('kritisk trafik är en viktig händelse med plats och text, inte ett larm', async () => {
    rendera([trafik('t', { content: 'Personbil i höger körfält.' })])
    expect(
      await screen.findByRole('heading', { name: '1 viktig händelse i dag' }),
    ).toBeInTheDocument()
    const kort = screen.getByRole('button', { name: /Olycka/ })
    expect(kort).toHaveTextContent('Kritisk · Trafikverket · Skåne E6')
    expect(kort).toHaveTextContent('Personbil i höger körfält.')
  })

  it('med valda platser visas inte kritisk trafik på andra orter, men larm visas', async () => {
    localStorage.setItem(VALDA_PLATSER_NYCKEL, JSON.stringify(['Kungälv']))
    svar.sektioner = [{ plats: 'Kungälv', lan: null, handelser: [] }]
    rendera([trafik('t'), händelse('vma', tid(23, 12), { severity: 'Kritisk', geography: 'Umeå' })])
    expect(
      await screen.findByRole('heading', { name: '1 kritiskt larm i dag' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Händelse vma')).toBeInTheDocument()
    expect(screen.queryByText('Olycka')).not.toBeInTheDocument()
  })

  it('ett larm från i morse är kvar fast det inte finns bland de senaste i flödet', async () => {
    svar.dagens = [händelse('morse', tid(23, 6), { severity: 'Kritisk' })]
    rendera([händelse('nyss', tid(23, 14))])
    expect(await screen.findByText('Händelse morse')).toBeInTheDocument()
  })

  it('påstår inte att det är lugnt när dagens larm inte gick att hämta', async () => {
    svar.dagensFel = true
    rendera([])
    expect(
      await screen.findByRole('heading', { name: 'Vi kunde inte hämta läget' }),
    ).toBeInTheDocument()
  })
})

describe('händelsen på egen sida', () => {
  it('öppnas från tidslinjen, och tillbaka leder till startsidan', async () => {
    const user = rendera([händelse('a', tid(23, 12))])
    await user.click(screen.getByRole('button', { name: /Händelse a/ }))
    expect(screen.getByTestId('adress')).toHaveTextContent('?handelse=a')
    expect(screen.getByRole('heading', { name: 'Händelse a' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Läs hos Polisen/ })).toHaveAttribute(
      'href',
      'https://kalla.example/a',
    )
    await user.click(screen.getByRole('button', { name: 'Tillbaka' }))
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Händelse a' })).not.toBeInTheDocument(),
    )
    expect(screen.getByTestId('adress')).toBeEmptyDOMElement()
  })

  it('från en push: händelsen hämtas separat och tillbaka leder till startsidan', async () => {
    const user = rendera([], '/?handelse=gammal', händelse('gammal', tid(1, 12)))
    expect(screen.getByText('Text om gammal')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tillbaka' }))
    expect(screen.getByTestId('adress')).toBeEmptyDOMElement()
  })

  it('säger till när händelsen inte finns längre', () => {
    rendera([], '/?handelse=borta', null)
    expect(screen.getByText('Händelsen finns inte längre.')).toBeInTheDocument()
  })
})

describe('Ämnen', () => {
  const trafik = händelse('t', tid(23, 12), { sourceId: 2, title: 'Nedfallet träd' })

  it('visar ett kort per ämne som har källor, med antal och det senaste', async () => {
    svar.perÄmne = [{ amne: 'Trafik och resor', antal: 4, senaste: [trafik], helaLandet: null }]
    rendera([], '/?vy=amnen')
    expect(
      await screen.findByRole('link', { name: /^Trafik, 4 i dag\.\s*Nedfallet träd$/ }),
    ).toBeVisible()
    expect(screen.getByRole('link', { name: /Väder/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Kommun/ })).not.toBeInTheDocument()
    expect(screen.getByText('Hela landet · i dag')).toBeInTheDocument()
  })

  it('säger "Inget nytt i dag" bara när servern har svarat det', async () => {
    svar.perÄmne = null
    rendera([], '/?vy=amnen')
    expect(await screen.findByRole('alert')).toHaveTextContent('Vi kunde inte hämta')
    expect(screen.queryByText('Inget nytt i dag')).not.toBeInTheDocument()

    const tom = { antal: 0, senaste: [], helaLandet: null }
    svar.perÄmne = ['Trafik och resor', 'Väder och natur'].map((amne) => ({ amne, ...tom }))
    await userEvent.click(screen.getByRole('button', { name: 'Försök igen' }))
    expect(await screen.findAllByText('Inget nytt i dag')).toHaveLength(2)
  })

  it('med valda platser visas det som gäller hela landet utan att räknas', async () => {
    localStorage.setItem(VALDA_PLATSER_NYCKEL, JSON.stringify(['Kungälv']))
    const riket = händelse('r', tid(23, 9), { title: 'Orange varning', isNational: true })
    svar.perÄmne = [{ amne: 'Väder och natur', antal: 0, senaste: [], helaLandet: riket }]
    rendera([], '/?vy=amnen')
    const kort = await screen.findByRole('link', { name: /Hela landet: Orange varning/ })
    expect(kort).toHaveTextContent('0 i dag')
    expect(fetchÄmnenIDag).toHaveBeenLastCalledWith(
      tid(23, 0).toISOString(),
      tid(24, 0).toISOString(),
      ['Kungälv'],
    )
  })

  it('öppnar ett ämne, en händelse därifrån, och går tillbaka samma väg', async () => {
    svar.ämnets = [trafik]
    const user = rendera([], '/?vy=amnen')
    await user.click(await screen.findByRole('link', { name: /Trafik/ }))
    expect(screen.getByRole('heading', { name: 'Trafik', level: 1 })).toBeInTheDocument()
    expect(fetchEvents).toHaveBeenLastCalledWith({
      amne: 'Trafik och resor',
      page: 1,
      pageSize: 50,
    })

    await user.click(await screen.findByRole('button', { name: /Nedfallet träd/ }))
    expect(screen.getByRole('link', { name: /Läs hos Trafikverket/ })).toBeInTheDocument()

    await user.click(screen.getAllByRole('button', { name: 'Tillbaka' }).at(-1)!)
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: /Läs hos/ })).not.toBeInTheDocument(),
    )
    expect(screen.getByTestId('adress')).toHaveTextContent('?amne=Trafik+och+resor')
    await user.click(screen.getByRole('button', { name: 'Tillbaka' }))
    expect(await screen.findByRole('heading', { name: 'Ämnen' })).toBeInTheDocument()
  })

  it('ett ämne med valda platser hämtar platsernas och hela landets, och visar larm', async () => {
    localStorage.setItem(VALDA_PLATSER_NYCKEL, JSON.stringify(['Kungälv']))
    svar.sektioner = [{ plats: 'Kungälv', lan: null, handelser: [] }]
    svar.dagens = [
      händelse('storm', tid(23, 6), { severity: 'Kritisk', sourceId: 3, geography: 'Umeå' }),
    ]
    rendera([], '/?amne=V%C3%A4der+och+natur')
    // En gång på startsidan under, och en gång i ämnet.
    expect(await screen.findAllByRole('button', { name: /Händelse storm/ })).toHaveLength(2)
    expect(screen.getByText(/SMHI anger län, inte kommun/)).toBeInTheDocument()
    expect(fetchEvents).toHaveBeenLastCalledWith(
      expect.objectContaining({ amne: 'Väder och natur', platser: ['Kungälv', 'Nationellt'] }),
    )
  })

  it('säger att det är tomt för platserna när ingen vädervarning gäller dem', async () => {
    localStorage.setItem(VALDA_PLATSER_NYCKEL, JSON.stringify(['Göteborg']))
    svar.sektioner = [{ plats: 'Göteborg', lan: null, handelser: [] }]
    rendera([], '/?amne=V%C3%A4der+och+natur')
    expect(await screen.findByText(/^Inget för Göteborg/)).toBeInTheDocument()
    expect(screen.getByText(/SMHI anger län, inte kommun/)).toBeInTheDocument()
  })

  it('ett långt ämne går att ladda fler av', async () => {
    svar.ämnets = [trafik]
    svar.ämnetsTotal = 300
    const user = rendera([], '/?amne=Trafik+och+resor')
    await user.click(await screen.findByRole('button', { name: 'Ladda fler' }))
    await waitFor(() =>
      expect(fetchEvents).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 })),
    )
  })

  it('säger inte att det är tomt förrän larmen också är kontrollerade', async () => {
    svar.dagensFel = true
    rendera([], '/?amne=Trafik+och+resor')
    expect(await screen.findByText(/kontrollera om det finns kritiska larm/)).toBeInTheDocument()
    expect(screen.queryByText('Inga händelser hittades.')).not.toBeInTheDocument()
  })

  it('ett fel på platsernas händelser stör inte ämnet, som hämtas för sig', async () => {
    localStorage.setItem(VALDA_PLATSER_NYCKEL, JSON.stringify(['Skåne län']))
    svar.fel = true
    rendera([], '/?amne=Trafik+och+resor')
    expect(
      await screen.findByText('Inget för Skåne län de senaste 30 dagarna.'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/kritiska larm just nu/)).not.toBeInTheDocument()
  })

  it('sidomenyn går att öppna härifrån', async () => {
    const user = rendera([], '/?vy=amnen')
    await user.click(screen.getByRole('button', { name: /Alla källor/ }))
    expect(onÖppnaMeny).toHaveBeenCalled()
  })
})

describe('Sök', () => {
  const vägarbete = händelse('v', tid(23, 12), { sourceId: 2, title: 'Vägarbete hela veckan' })

  it('visar förslag, söker med Enter, minns sökningen och öppnar en träff', async () => {
    svar.ämnets = [vägarbete]
    const user = rendera([], '/?vy=sok')
    expect(await screen.findByRole('button', { name: 'SMHI' })).toBeInTheDocument()
    expect(fetchEvents).not.toHaveBeenCalled()

    await user.type(screen.getByRole('searchbox'), '  vägarbete {Enter}')
    expect(await screen.findByRole('button', { name: 'Alla 1' })).toBeInTheDocument()
    expect(fetchEvents).toHaveBeenLastCalledWith({
      sokord: 'vägarbete',
      platser: [],
      medHelaLandet: false,
      från: new Date(2026, 10, 23).toISOString(),
      page: 1,
      pageSize: 50,
    })
    expect(screen.getByText('Vägarbete', { selector: 'mark' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Vägarbete hela veckan/ }))
    expect(screen.getByTestId('adress')).toHaveTextContent('&handelse=v')
    expect(screen.getByRole('link', { name: /Läs hos Trafikverket/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tillbaka' }))
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: /Läs hos/ })).not.toBeInTheDocument(),
    )
    expect(läsSenasteSökningar()).toEqual(['vägarbete'])
  })

  it('utan träffar för platserna går det att söka i hela landet', async () => {
    localStorage.setItem(VALDA_PLATSER_NYCKEL, JSON.stringify(['Kungälv']))
    const user = rendera([], '/?sok=sn%C3%B6storm')
    expect(
      await screen.findByRole('heading', { name: 'Inga träffar på ”snöstorm”' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/Vi har sökt i Kungälv de senaste 30 dagarna/)).toBeInTheDocument()
    expect(fetchEvents).toHaveBeenLastCalledWith(
      expect.objectContaining({ platser: ['Kungälv'], medHelaLandet: true }),
    )

    await user.click(screen.getByRole('link', { name: 'Sök i hela landet' }))
    expect(await screen.findByText(/Vi har sökt i hela landet/)).toBeInTheDocument()
    expect(fetchEvents).toHaveBeenLastCalledWith(
      expect.objectContaining({ sokord: 'snöstorm', platser: [], medHelaLandet: false }),
    )
    expect(screen.queryByRole('link', { name: 'Sök i hela landet' })).not.toBeInTheDocument()
  })

  it('källor och händelser går att visa var för sig', async () => {
    svar.ämnets = [vägarbete]
    svar.ämnetsTotal = 14
    const user = rendera([], '/?sok=trafik')
    await user.click(await screen.findByRole('button', { name: 'Källor 1' }))
    expect(screen.getByRole('link', { name: /Trafikverket/ })).toHaveAttribute(
      'href',
      '/?shortName=Trafikverket',
    )
    expect(screen.queryByRole('button', { name: /Vägarbete/ })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Händelser 14' }))
    expect(screen.getByRole('button', { name: /Vägarbete/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Trafikverket/ })).not.toBeInTheDocument()
  })

  it('ett fel ser inte ut som inga träffar', async () => {
    vi.mocked(fetchEvents).mockRejectedValueOnce(new Error('nere'))
    rendera([], '/?sok=brand')
    expect(await screen.findByRole('alert')).toHaveTextContent('Vi kunde inte söka')
    expect(screen.queryByText(/Inga träffar/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Alla/ })).not.toBeInTheDocument()
  })
})

it('platsknappen öppnar platsvalet', async () => {
  const user = rendera([])
  await user.click(screen.getByRole('button', { name: /Byt plats/ }))
  expect(screen.getByRole('heading', { name: 'Välj platser' })).toBeInTheDocument()
  expect(screen.getByText('Platsfiltret')).toBeInTheDocument()
})

describe('texterna', () => {
  it('källans text visas bara när rubriken är kort', () => {
    const text = 'Personbil  i höger\nkörfält.'
    expect(ingress({ title: 'Olycka', content: text })).toBe('Personbil i höger körfält.')
    expect(ingress({ title: 'Olycka', content: 'Olycka' })).toBeNull()
    expect(
      ingress({ title: 'Julmarknaden flyttas till lördag i Kungälv', content: text }),
    ).toBeNull()
  })

  it('saknad geografi räknas som hela landet', () => {
    expect(platsnamn({ geography: null, isNational: false })).toBe('Hela landet')
    expect(platsnamn({ geography: 'Kungälv', isNational: false })).toBe('Kungälv')
  })

  it('typerna visas bara när alla händelser i gruppen har en', () => {
    const grupp = (typer: (string | null)[]) =>
      ({ händelser: typer.map((eventType) => ({ eventType })) }) as Parameters<typeof gruppText>[0]
    expect(gruppText(grupp(['Stöld', 'Skadegörelse', 'Stöld']))).toBe(
      '3 händelser: stöld, skadegörelse',
    )
    expect(gruppText(grupp(['Stöld', null, 'Stöld']))).toBe('3 händelser')
  })

  it('tomma listor ger inga dagar', () => {
    expect(delaIDagar([], NU)).toEqual([])
  })
})
