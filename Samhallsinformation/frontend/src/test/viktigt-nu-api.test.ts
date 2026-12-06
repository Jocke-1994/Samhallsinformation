import { beforeEach, describe, expect, it, vi } from 'vitest'

// fetchViktigtNu: sluttiden räknas från när svaret kom, och ett oväntat svar
// blir ett fel i hämtningen i stället för en krasch i det röda fältet.

const svar = vi.fn<() => Promise<Response>>()
vi.mock('../api/hamta', () => ({
  publikFetch: () => svar(),
  felFranSvar: async () => new Error('fel'),
}))
vi.mock('../api/adminFetch', () => ({ adminFetch: vi.fn(), getToken: () => null }))

const { fetchViktigtNu } = await import('../api/viktigtNu')

beforeEach(() => svar.mockReset())

describe('fetchViktigtNu', () => {
  it('sätter slutMs från serverns tid kvar', async () => {
    svar.mockResolvedValue(new Response(JSON.stringify([{ id: 'a', sekunderKvar: 60 }])))
    const före = Date.now()
    const [m] = await fetchViktigtNu()
    expect(m.slutMs).toBeGreaterThanOrEqual(före + 60_000)
    expect(m.slutMs).toBeLessThanOrEqual(Date.now() + 60_000)
  })

  it('kastar på ett svar som inte är en lista', async () => {
    svar.mockResolvedValue(new Response(JSON.stringify({ fel: 'proxy' })))
    await expect(fetchViktigtNu()).rejects.toThrow('oväntat svar')
  })
})
