import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Source } from '../types'

// Skiva 3: sidomenyn med ämnen (flaggan meny_amnen).

const auth = { email: null as string | null }
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('../api/sources', () => ({
  fetchAmnen: async () => [
    'Polis och rätt',
    'Kris och beredskap',
    'Väder och natur',
    'Myndighetsnyheter',
  ],
}))
vi.mock('../api/userSources', () => ({ fetchUserSources: vi.fn() }))

const { fetchUserSources } = await import('../api/userSources')
const { default: AmnesMeny } = await import('../components/Sidebar/AmnesMeny')
const { grupperaPerAmne, matcharSok, gruppensAmne, flyttaInomDelmangd } =
  await import('../lib/amnesMeny')

const källa = (id: number, name: string, shortName: string, amne?: string): Source =>
  ({ id, name, shortName, isActive: true, amne }) as Source

const KÄLLOR = [
  källa(1, 'Polisen', 'Polisen', 'Polis och rätt'),
  källa(2, 'Polisen Efterlysningar', 'Polisen', 'Polis och rätt'),
  källa(3, 'SMHI', 'SMHI', 'Väder och natur'),
  källa(4, 'Krisinformation', 'Krisinformation', 'Kris och beredskap'),
  källa(5, 'MSB', 'MSB', 'Kris och beredskap'),
  källa(6, 'Okänd myndighet', 'Okänd'),
]

function grupper(källor: Source[]) {
  const m = new Map<string, Source[]>()
  for (const s of källor) m.set(s.shortName, [...(m.get(s.shortName) ?? []), s])
  return m
}

function rendera(props: Partial<React.ComponentProps<typeof AmnesMeny>> = {}) {
  const onValjKalla = vi.fn()
  const sparaOrdning = vi.fn()
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const g = grupper(KÄLLOR)
  const ui = (p: Partial<React.ComponentProps<typeof AmnesMeny>>) => (
    <QueryClientProvider client={qc}>
      <AmnesMeny
        sourceGroups={g}
        ordning={[...g.keys()]}
        isLoggedIn={false}
        aktivKalla={null}
        onValjKalla={onValjKalla}
        sparaOrdning={sparaOrdning}
        {...p}
      />
    </QueryClientProvider>
  )
  const { rerender } = render(ui(props))
  return { onValjKalla, sparaOrdning, byt: (p: typeof props) => rerender(ui({ ...props, ...p })) }
}

beforeEach(() => {
  auth.email = null
  vi.mocked(fetchUserSources).mockReset().mockResolvedValue([])
})

describe('grupperaPerAmne', () => {
  it('följer ämnesordningen, hoppar över tomma ämnen och sorterar källorna', () => {
    const r = grupperaPerAmne(grupper(KÄLLOR), [
      'Polis och rätt',
      'Trafik och resor',
      'Kris och beredskap',
    ])
    expect(r.map((x) => x.amne)).toEqual([
      'Polis och rätt',
      'Kris och beredskap',
      // Okända ämnen hamnar sist, i bokstavsordning med Myndighetsnyheter sist.
      'Väder och natur',
      'Myndighetsnyheter',
    ])
    expect(r[1].kortnamn).toEqual(['Krisinformation', 'MSB'])
  })

  it('en källa utan ämne hamnar under Myndighetsnyheter', () => {
    expect(gruppensAmne([källa(9, 'X', 'X')])).toBe('Myndighetsnyheter')
    expect(gruppensAmne(undefined)).toBe('Myndighetsnyheter')
  })
})

describe('grupperaPerAmne utan ämneslista', () => {
  it('ger en fast ordning (bokstavsordning, Myndighetsnyheter sist)', () => {
    expect(grupperaPerAmne(grupper(KÄLLOR), []).map((x) => x.amne)).toEqual([
      'Kris och beredskap',
      'Polis och rätt',
      'Väder och natur',
      'Myndighetsnyheter',
    ])
  })
})

describe('flyttaInomDelmangd', () => {
  it('behåller övrigas platser och fyller delmängdens platser i ny ordning', () => {
    expect(flyttaInomDelmangd(['A', 'B', 'C', 'D'], ['D', 'B'])).toEqual(['A', 'D', 'C', 'B'])
  })
})

describe('matcharSok', () => {
  const polisen = grupper(KÄLLOR).get('Polisen')!
  it('matchar kortnamn, källnamn och ämne utan hänsyn till versaler', () => {
    expect(matcharSok('Polisen', polisen, 'POLIS')).toBe(true)
    expect(matcharSok('Polisen', polisen, 'efterlys')).toBe(true)
    expect(matcharSok('Polisen', polisen, 'rätt')).toBe(true)
    expect(matcharSok('Polisen', polisen, 'smhi')).toBe(false)
    expect(matcharSok('Polisen', polisen, '  ')).toBe(true)
  })
})

describe('AmnesMeny', () => {
  it('visar ämnena hopfällda med antal källor, och fäller ut vid klick', async () => {
    const { onValjKalla } = rendera()
    const polis = await screen.findByRole('button', { name: /Polis och rätt/ })
    expect(polis).toHaveAttribute('aria-expanded', 'false')
    expect(polis).toHaveTextContent('1')
    expect(screen.queryByRole('button', { name: 'Polisen' })).toBeNull()

    await userEvent.click(polis)
    expect(polis).toHaveAttribute('aria-expanded', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Polisen' }))
    expect(onValjKalla).toHaveBeenCalledWith('Polisen')
  })

  it('ämnet med den valda källan är utfällt, och går att fälla ihop', async () => {
    rendera({ aktivKalla: 'SMHI' })
    const väder = await screen.findByRole('button', { name: /Väder och natur/ })
    expect(väder).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'SMHI' })).toBeInTheDocument()
    await userEvent.click(väder)
    expect(väder).toHaveAttribute('aria-expanded', 'false')
  })

  it('väljs en källa i ett hopfällt ämne igen fälls ämnet ut', async () => {
    const { byt } = rendera({ aktivKalla: 'SMHI' })
    const väder = await screen.findByRole('button', { name: /Väder och natur/ })
    await userEvent.click(väder)
    byt({ aktivKalla: 'Polisen' })
    byt({ aktivKalla: 'SMHI' })
    expect(screen.getByRole('button', { name: /Väder och natur/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
  })

  it('en vald källa som inte finns i menyn fäller inte ut något ämne', async () => {
    rendera({ aktivKalla: 'Finns inte' })
    const ämnen = await screen.findAllByRole('button', { expanded: false })
    expect(ämnen.length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { expanded: true })).toBeNull()
  })

  it('aria-controls pekar på listan som finns (id utan mellanslag)', async () => {
    rendera({ aktivKalla: 'Polisen' })
    const polis = await screen.findByRole('button', { name: /Polis och rätt/ })
    const id = polis.getAttribute('aria-controls')!
    expect(id).not.toMatch(/\s/)
    expect(document.getElementById(id)).toContainElement(
      screen.getByRole('button', { name: 'Polisen' }),
    )
  })

  it('sökningen töms när man väljer en träff', async () => {
    const { onValjKalla } = rendera()
    const sök = screen.getByRole('searchbox', { name: 'Sök källa eller ämne' })
    await userEvent.type(sök, 'smhi')
    await userEvent.click(screen.getByRole('button', { name: 'SMHI' }))
    expect(onValjKalla).toHaveBeenCalledWith('SMHI')
    expect(sök).toHaveValue('')
  })

  it('sökningen visar matchande källor direkt, eller att inget matchar', async () => {
    rendera()
    const sök = screen.getByRole('searchbox', { name: 'Sök källa eller ämne' })
    await userEvent.type(sök, 'kris')
    expect(screen.getByRole('button', { name: 'Krisinformation' })).toBeInTheDocument()
    // MSB hör till ämnet Kris och beredskap och matchar därför också.
    expect(screen.getByRole('button', { name: 'MSB' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'SMHI' })).toBeNull()

    await userEvent.clear(sök)
    await userEvent.type(sök, 'xyz')
    expect(screen.getByText('Inga källor matchar ”xyz”.')).toBeInTheDocument()
  })

  it('besökare ser ingen Mina källor-rubrik', async () => {
    rendera()
    await screen.findByRole('button', { name: /Polis och rätt/ })
    expect(screen.queryByText('Mina källor')).toBeNull()
    expect(fetchUserSources).not.toHaveBeenCalled()
  })

  it('inloggade ser sina tillagda källor överst, i sin egen ordning', async () => {
    auth.email = 'a@b.se'
    vi.mocked(fetchUserSources).mockResolvedValue([
      { sourceId: 3, shortName: 'SMHI', isActive: true, sortOrder: 0 },
      { sourceId: 2, shortName: 'Polisen', isActive: true, sortOrder: 1 },
      // Bara sorterad, aldrig tillagd: räknas inte.
      { sourceId: 5, shortName: 'MSB', isActive: false, sortOrder: 2 },
    ])
    rendera({ isLoggedIn: true, ordning: ['SMHI', 'Polisen', 'MSB', 'Krisinformation', 'Okänd'] })

    await screen.findByText('Mina källor')
    // Ämnena är hopfällda: de källknappar som syns är Mina källor.
    const smhi = screen.getByRole('button', { name: 'SMHI' })
    const polisen = screen.getByRole('button', { name: 'Polisen' })
    expect(smhi.compareDocumentPosition(polisen) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'MSB' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Sortera mina källor' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })
})
