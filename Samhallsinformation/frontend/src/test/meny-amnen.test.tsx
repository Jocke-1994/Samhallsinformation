import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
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
const { grupperaPerAmne, matcharSok, gruppensAmne } = await import('../lib/amnesMeny')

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
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const g = grupper(KÄLLOR)
  render(
    <QueryClientProvider client={qc}>
      <AmnesMeny
        sourceGroups={g}
        ordning={[...g.keys()]}
        isLoggedIn={false}
        aktivKalla={null}
        onValjKalla={onValjKalla}
        {...props}
      />
    </QueryClientProvider>,
  )
  return { onValjKalla }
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
      // Okända ämnen hamnar sist, i den ordning de dök upp.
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

    const rubrik = await screen.findByText('Mina källor')
    const lista = rubrik.parentElement!
    const knappar = within(lista)
      .getAllByRole('button')
      .map((b) => b.textContent)
    expect(knappar.slice(0, 2)).toEqual(['SMHI', 'Polisen'])
    expect(knappar).not.toContain('MSB')
  })
})
