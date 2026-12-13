import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { FaqItem } from '../api/faq'
import { MOBIL_FRAGA } from '../hooks/useArMobil'

// FAQ-hantering på mobil (under 640 px): kort i stället för tabell. I tabellen
// klipptes svaret och kategorin bort på en 360 px telefon.

vi.mock('../api/faq', () => ({
  fetchAdminFaq: vi.fn(),
  createFaqItem: vi.fn(),
  updateFaqItem: vi.fn(),
  deleteFaqItem: vi.fn(),
}))
vi.mock('../context/FeatureFlagsContext', () => ({ useFeatureFlagsAdmin: () => ({ flaggor: {} }) }))

const faq = await import('../api/faq')
const { default: AdminFaq } = await import('../components/Admin/AdminFaq')

const FRÅGA: FaqItem = {
  id: 'f1',
  kategori: 'Konto',
  publicerad: false,
  fraga: 'Hur byter jag lösenord?',
  svar: 'Under Konto.',
  flagKey: null,
}

function sättSkärm(mobil: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((fråga: string) => ({
      matches: mobil && fråga === MOBIL_FRAGA,
      media: fråga,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  )
}

function rendera() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <AdminFaq />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  sättSkärm(true)
  vi.mocked(faq.fetchAdminFaq).mockReset().mockResolvedValue([FRÅGA])
  vi.mocked(faq.updateFaqItem).mockReset().mockResolvedValue(FRÅGA)
})
afterEach(() => vi.unstubAllGlobals())

describe('FAQ-hantering på mobil', () => {
  it('visar frågan som ett kort med svar, kategori och status, utan tabell', async () => {
    rendera()
    const kort = (await screen.findByText('Hur byter jag lösenord?')).closest('li') as HTMLElement
    expect(kort).toHaveTextContent('Under Konto.')
    expect(within(kort).getByText('Konto')).toBeInTheDocument()
    expect(within(kort).getByRole('button', { name: /^Dold/ })).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('statusknappen på kortet publicerar frågan', async () => {
    rendera()
    await userEvent.click(
      await screen.findByRole('button', { name: /^Dold, tryck för att publicera/ }),
    )
    await waitFor(() => expect(faq.updateFaqItem).toHaveBeenCalledTimes(1))
    expect(vi.mocked(faq.updateFaqItem).mock.calls[0][1]).toMatchObject({ publicerad: true })
  })

  it('på dator är det fortfarande en tabell', async () => {
    sättSkärm(false)
    rendera()
    expect(await screen.findByRole('table')).toBeInTheDocument()
  })
})
