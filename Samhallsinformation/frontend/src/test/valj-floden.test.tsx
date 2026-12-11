import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { UserSourcePref } from '../api/userSources'
import type { Source } from '../types'

// Flaggan flode_val: bocka ur enskilda flöden i en grupp (skiva 6, PR C).

const flaggor: Record<string, boolean> = { alla_kallor: true, flode_val: true }
const auth = { isLoggedIn: true, email: 'a@b.se' as string | null }
vi.mock('../context/FeatureFlagsContext', () => ({
  useFlags: () => flaggor,
  useFlaggLäge: () => ({ läge: {}, laddat: true }),
}))
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('../components/Sidebar/Sidebar', () => ({ default: () => null }))
vi.mock('../components/common/MobilTopBar', () => ({ default: () => null }))
vi.mock('../components/Profile/MinaKallor/PolisenBevakningarLista', () => ({
  default: () => <p>Bevakningar här</p>,
}))

const polis = (id: number, name: string, flodeNamn: string, flodeExempel: string | null) =>
  ({
    id,
    name,
    shortName: 'Polisen',
    isActive: true,
    amne: 'Polis och rätt',
    flodeNamn,
    flodeExempel,
  }) as Source
const KALLOR: Source[] = [
  polis(1, 'Polisen', 'Händelser', 'Inbrott, Stockholm'),
  polis(3, 'Polisen Nyheter', 'Nyheter', null),
  polis(2, 'Polisen Efterlysningar', 'Efterlysningar', 'Polisen söker vittnen'),
  {
    id: 4,
    name: 'Läkemedelsverket',
    shortName: 'Läkemedelsverket',
    isActive: true,
    amne: 'Polis och rätt',
    flodeNamn: 'Händelser',
  } as Source,
]
let KALLOR_NU = KALLOR
vi.mock('../api/sources', () => ({
  fetchSources: async () => KALLOR_NU,
  fetchAmnen: async () => ['Polis och rätt'],
}))
vi.mock('../api/userSources', () => ({
  fetchUserSources: vi.fn(),
  saveUserSources: vi.fn(),
  sattFlode: vi.fn(),
}))

const { fetchUserSources, saveUserSources, sattFlode } = await import('../api/userSources')
const { default: AllaKallorPage } = await import('../pages/AllaKallorPage')
const { default: MinaKallor } = await import('../components/Profile/MinaKallor')

const pref = (sourceId: number, isActive: boolean): UserSourcePref => ({
  sourceId,
  shortName: 'Polisen',
  isActive,
  sortOrder: sourceId,
})

function med(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  KALLOR_NU = KALLOR
  flaggor.flode_val = true
  flaggor.kallor_polisen_filter = false
  auth.isLoggedIn = true
  auth.email = 'a@b.se'
  vi.mocked(fetchUserSources)
    .mockReset()
    .mockResolvedValue([pref(1, true), pref(2, true), pref(3, true)])
  vi.mocked(saveUserSources).mockReset().mockResolvedValue()
  vi.mocked(sattFlode).mockReset().mockResolvedValue()
})

describe('Alla källor: välj flöden', () => {
  it('utan flaggan visas den gamla raden och ingen lista', async () => {
    flaggor.flode_val = false
    med(<AllaKallorPage />)
    expect(await screen.findByText(/Även/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /av 3 flöden/ })).toBeNull()
  })

  it('följer man gruppen öppnas flödena med namn och exempeltext', async () => {
    med(<AllaKallorPage />)
    const oppna = await screen.findByRole('button', { name: '3 av 3 flöden ▾' })
    await userEvent.click(oppna)
    expect(oppna).toHaveAttribute('aria-expanded', 'true')
    const lista = screen.getByRole('group', { name: /Visa i Mitt flöde/ })
    const rutor = within(lista).getAllByRole('checkbox')
    // Huvudflödet först, sedan i namnordning.
    expect(rutor.map((r) => r.closest('label')!.textContent)).toEqual([
      'HändelserT.ex. ”Inbrott, Stockholm”',
      'EfterlysningarT.ex. ”Polisen söker vittnen”',
      'Nyheter',
    ])
    rutor.forEach((r) => expect(r).toBeChecked())
  })

  it('bocka ur ett flöde sparar bara det flödet', async () => {
    med(<AllaKallorPage />)
    await userEvent.click(await screen.findByRole('button', { name: '3 av 3 flöden ▾' }))
    // Servern svarar med det nya valet när valen hämtas om.
    vi.mocked(fetchUserSources).mockResolvedValue([pref(1, true), pref(2, true), pref(3, false)])
    await userEvent.click(screen.getByRole('checkbox', { name: /Nyheter/ }))
    await waitFor(() => expect(sattFlode).toHaveBeenCalledWith(3, false))
    expect(saveUserSources).not.toHaveBeenCalled()
    expect(await screen.findByRole('button', { name: '2 av 3 flöden ▴' })).toBeInTheDocument()
  })

  it('sista flödet frågar först, och Behåll ändrar inget', async () => {
    vi.mocked(fetchUserSources).mockResolvedValue([pref(1, true), pref(2, false), pref(3, false)])
    med(<AllaKallorPage />)
    await userEvent.click(await screen.findByRole('button', { name: '1 av 3 flöden ▾' }))
    await userEvent.click(screen.getByRole('checkbox', { name: /Händelser/ }))
    const fraga = screen.getByRole('alertdialog')
    expect(fraga).toHaveTextContent('slutar du följa Polisen')
    await userEvent.click(within(fraga).getByRole('button', { name: 'Behåll' }))
    expect(sattFlode).not.toHaveBeenCalled()
    expect(saveUserSources).not.toHaveBeenCalled()
    expect(screen.getByRole('checkbox', { name: /Händelser/ })).toBeChecked()
  })

  it('Sluta följa i frågan slutar följa hela gruppen', async () => {
    vi.mocked(fetchUserSources).mockResolvedValue([pref(1, true), pref(2, false), pref(3, false)])
    med(<AllaKallorPage />)
    await userEvent.click(await screen.findByRole('button', { name: '1 av 3 flöden ▾' }))
    await userEvent.click(screen.getByRole('checkbox', { name: /Händelser/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Sluta följa' }))
    await waitFor(() => expect(saveUserSources).toHaveBeenCalledTimes(1))
    expect(vi.mocked(saveUserSources).mock.calls[0][0].every((u) => !u.isActive)).toBe(true)
    expect(sattFlode).not.toHaveBeenCalled()
  })

  it('följer man inte gruppen visas flödenas namn, och en källa med ett flöde säger det', async () => {
    vi.mocked(fetchUserSources).mockResolvedValue([])
    med(<AllaKallorPage />)
    expect(await screen.findByText('Händelser, Efterlysningar, Nyheter')).toBeInTheDocument()
    expect(screen.getByText('Ett flöde, inget att välja')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /flöden ▾/ })).toBeNull()
  })

  it('ett följt flöde som admin pausat räknas och visas', async () => {
    KALLOR_NU = KALLOR.map((k) => (k.id === 3 ? { ...k, isActive: false } : k))
    vi.mocked(fetchUserSources).mockResolvedValue([pref(1, true), pref(2, false), pref(3, true)])
    med(<AllaKallorPage />)
    await userEvent.click(await screen.findByRole('button', { name: '2 av 3 flöden ▾' }))
    await userEvent.click(screen.getByRole('checkbox', { name: /Händelser/ }))
    // Inte sista flödet: Nyheter följs fortfarande.
    expect(screen.queryByRole('alertdialog')).toBeNull()
    await waitFor(() => expect(sattFlode).toHaveBeenCalledWith(1, false))
  })

  it('Behåll ger fokus tillbaka till kryssrutan', async () => {
    vi.mocked(fetchUserSources).mockResolvedValue([pref(1, true), pref(2, false), pref(3, false)])
    med(<AllaKallorPage />)
    await userEvent.click(await screen.findByRole('button', { name: '1 av 3 flöden ▾' }))
    await userEvent.click(screen.getByRole('checkbox', { name: /Händelser/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Behåll' }))
    expect(screen.getByRole('checkbox', { name: /Händelser/ })).toHaveFocus()
  })

  it('besökare ser den gamla raden', async () => {
    auth.isLoggedIn = false
    auth.email = null
    med(<AllaKallorPage />)
    expect(await screen.findByText(/Även/)).toBeInTheDocument()
    expect(screen.queryByText('Ett flöde, inget att välja')).toBeNull()
  })

  it('ett fel när flödet sparas visas', async () => {
    vi.mocked(sattFlode).mockRejectedValue(new Error('nej'))
    med(<AllaKallorPage />)
    await userEvent.click(await screen.findByRole('button', { name: '3 av 3 flöden ▾' }))
    await userEvent.click(screen.getByRole('checkbox', { name: /Nyheter/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Kunde inte spara ändringen')
    expect(screen.getByRole('checkbox', { name: /Nyheter/ })).toBeChecked()
  })
})

describe('Profil: Välj flöden', () => {
  // Servern som en lista som anropen ändrar, så att omhämtningar ger det nya läget.
  let server: UserSourcePref[] = []
  function profil(aktiva: number[], kallor: Source[] = KALLOR) {
    KALLOR_NU = kallor
    server = kallor.map((k) => pref(k.id, aktiva.includes(k.id)))
    vi.mocked(fetchUserSources).mockImplementation(async () => server.map((p) => ({ ...p })))
    vi.mocked(saveUserSources).mockImplementation(async (upd) => {
      for (const u of upd)
        server = server.map((p) => (p.sourceId === u.sourceId ? { ...p, ...u } : p))
    })
    vi.mocked(sattFlode).mockImplementation(async (id, pa) => {
      server = server.map((p) => (p.sourceId === id ? { ...p, isActive: pa } : p))
    })
    flaggor.kallor_aktiva = true
    flaggor.kallor_alla = false
    med(<MinaKallor />)
  }

  it('raden heter kortnamnet och sammanfattar vilka flöden som är av', async () => {
    profil([2, 3])
    expect(
      await screen.findByText('Efterlysningar, Nyheter · Händelser avstängt'),
    ).toBeInTheDocument()
    expect(screen.getByText('Polisen')).toBeInTheDocument()
  })

  it('alla på: Alla flöden, och bevakningarna ligger under Händelser när listan är öppen', async () => {
    flaggor.kallor_polisen_filter = true
    profil([1, 2, 3])
    expect(
      await screen.findByText('Alla flöden: Händelser, Efterlysningar, Nyheter'),
    ).toBeInTheDocument()
    expect(screen.getByText('Bevakningar här')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Välj flöden ▾' }))
    const handelser = screen.getByRole('checkbox', { name: /Händelser/ }).closest('label')!
    expect(handelser.nextElementSibling).toHaveTextContent('Bevakningar här')
  })

  it('bevakningarna visas inte när Händelser är av', async () => {
    flaggor.kallor_polisen_filter = true
    profil([2, 3])
    await screen.findByText(/Händelser avstängt/)
    expect(screen.queryByText('Bevakningar här')).toBeNull()
  })

  it('bocka i ett flöde i profilen sparar det', async () => {
    profil([1, 2])
    await userEvent.click(await screen.findByRole('button', { name: 'Välj flöden ▾' }))
    await userEvent.click(screen.getByRole('checkbox', { name: /Nyheter/ }))
    await waitFor(() => expect(sattFlode).toHaveBeenCalledWith(3, true))
    expect(
      await screen.findByText('Alla flöden: Händelser, Efterlysningar, Nyheter'),
    ).toBeInTheDocument()
  })

  it('sista flödet: Ta bort tar bort gruppen, och Följ igen ger alla flöden', async () => {
    profil([3])
    await userEvent.click(await screen.findByRole('button', { name: 'Välj flöden ▾' }))
    await userEvent.click(screen.getByRole('checkbox', { name: /Nyheter/ }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('tas Polisen bort')
    await userEvent.click(screen.getByRole('button', { name: 'Ta bort' }))
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Polisen togs bort från Aktiva källor.',
    )
    expect(sattFlode).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Följ igen' }))
    await waitFor(() => expect(saveUserSources).toHaveBeenCalledTimes(2))
    expect(
      vi.mocked(saveUserSources).mock.calls[1][0].map((u) => [u.sourceId, u.isActive]),
    ).toEqual([
      [1, true],
      [3, true],
      [2, true],
    ])
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull())
  })

  it('misslyckas borttagningen visas inget Följ igen', async () => {
    profil([3])
    vi.mocked(saveUserSources).mockRejectedValue(new Error('nej'))
    await userEvent.click(await screen.findByRole('button', { name: 'Välj flöden ▾' }))
    await userEvent.click(screen.getByRole('checkbox', { name: /Nyheter/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Ta bort' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('kunde inte sparas')
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('ett följt flöde som admin stängt av går att ta bort', async () => {
    const avstangd = KALLOR.map((k) => (k.id === 3 ? { ...k, isActive: false } : k))
    profil([3], avstangd)
    await userEvent.click(await screen.findByRole('button', { name: 'Välj flöden ▾' }))
    await userEvent.click(screen.getByRole('checkbox', { name: /Nyheter/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Ta bort' }))
    await waitFor(() => expect(saveUserSources).toHaveBeenCalledTimes(1))
    expect(vi.mocked(saveUserSources).mock.calls[0][0]).toEqual([
      { sourceId: 3, isActive: false, sortOrder: 3 },
    ])
  })

  it('medan ett flöde sparas är övriga ändringar låsta', async () => {
    profil([1, 2])
    let klar = () => {}
    vi.mocked(sattFlode).mockImplementation(() => new Promise<void>((r) => (klar = r)))
    await userEvent.click(await screen.findByRole('button', { name: 'Välj flöden ▾' }))
    await userEvent.click(screen.getByRole('checkbox', { name: /Nyheter/ }))
    await userEvent.click(screen.getByRole('button', { name: '- Ta bort' }))
    expect(saveUserSources).not.toHaveBeenCalled()
    klar()
  })

  it('en källa med ett flöde har ingen Välj flöden-knapp', async () => {
    profil([4])
    expect(await screen.findByText('Ett flöde')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Välj flöden/ })).toBeNull()
  })
})
