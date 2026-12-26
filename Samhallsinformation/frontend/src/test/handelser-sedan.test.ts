import { beforeEach, expect, it, vi } from 'vitest'

// Dagens larm och viktiga händelser hämtas för hela dagen, sida för sida.

const publikFetch = vi.hoisted(() => vi.fn())
vi.mock('../api/hamta', () => ({
  publikFetch,
  felFranSvar: async (_: Response, namn: string) => new Error(namn),
}))
vi.stubEnv('VITE_USE_MOCK', 'false')

const { fetchHändelserSedan } = await import('../api/events')

const FRÅN = '2026-12-22T23:00:00.000Z'
const sida = (events: { id: string; severity: string }[], total: number) => ({
  ok: true,
  json: async () => ({ total, events }),
})

beforeEach(() => publikFetch.mockReset())

it('hämtar alla sidor och frågar efter rätt nivåer', async () => {
  publikFetch
    .mockResolvedValueOnce(sida([{ id: 'a', severity: 'Kritisk' }], 101))
    .mockResolvedValueOnce(sida([{ id: 'b', severity: 'Viktigt' }], 101))
  const svar = await fetchHändelserSedan(FRÅN, ['Kritisk', 'Viktigt'])
  expect(svar.map((e) => e.id)).toEqual(['a', 'b'])
  expect(publikFetch).toHaveBeenCalledTimes(2)
  const fråga = new URL(publikFetch.mock.calls[1][0], 'https://x.se').searchParams
  expect(fråga.getAll('severity')).toEqual(['Kritisk', 'Viktigt'])
  expect(fråga.get('from')).toBe(FRÅN)
  expect(fråga.get('aktuella')).toBe('true')
  expect(fråga.get('page')).toBe('2')
})

it('sorterar bort andra nivåer om servern inte känner till filtret', async () => {
  publikFetch.mockResolvedValueOnce(
    sida(
      [
        { id: 'a', severity: 'Kritisk' },
        { id: 'b', severity: 'Bra att veta' },
      ],
      2,
    ),
  )
  expect((await fetchHändelserSedan(FRÅN, ['Kritisk'])).map((e) => e.id)).toEqual(['a'])
})

it('ett fel blir ett fel, inte en tom lista', async () => {
  publikFetch.mockResolvedValueOnce({ ok: false })
  await expect(fetchHändelserSedan(FRÅN, ['Kritisk'])).rejects.toThrow()
})
