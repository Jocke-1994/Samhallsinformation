import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Uppdatering } from '../api/uppdateringar'
import type { LoggPost } from '../api/activityLog'
import { MOBIL_FRAGA } from '../hooks/useArMobil'
import { kategori, senastePushFör, sorteraFörLista } from '../lib/uppdateringStatus'

// Uppdateringar på mobil: filter med antal, kommande överst, detaljbladet vid
// tryck, och pushen utgår från uppdateringen. "Push skickad" läses ur
// Aktivitetsloggen och kopplas via uppdateringens titel.

vi.mock('../api/uppdateringar', async () => {
  const faktisk =
    await vi.importActual<typeof import('../api/uppdateringar')>('../api/uppdateringar')
  return {
    ...faktisk,
    fetchAdminUppdateringar: vi.fn(),
    createUppdatering: vi.fn(),
    updateUppdatering: vi.fn(),
    deleteUppdatering: vi.fn(),
  }
})
vi.mock('../api/featureFlags', () => ({ fetchAdminFeatureFlags: vi.fn().mockResolvedValue([]) }))
vi.mock('../api/faq', () => ({ fetchAdminFaq: vi.fn().mockResolvedValue([]) }))
vi.mock('../api/push', () => ({ sendNewVersionNotice: vi.fn(), fetchNyVersionMottagare: vi.fn() }))
vi.mock('../api/activityLog', () => ({ fetchAdminActivityLog: vi.fn() }))

const api = await import('../api/uppdateringar')
const push = await import('../api/push')
const logg = await import('../api/activityLog')
const { default: AdminUppdateringar } = await import('../components/Admin/AdminUppdateringar')

const BAS: Uppdatering = {
  id: 'a',
  titel: 'Logga in och skapa konto',
  datum: '2026-09-15T00:00:00Z',
  publicerad: true,
  punkter: [
    {
      id: 'p1',
      typ: 'ny-funktion',
      plats: 'Konto',
      text: 'Skapa konto och logga in.',
      synlighet: 'alla',
    },
  ],
  schemalagdPubliceringUtc: null,
  schemalagdaFlaggor: [],
  skickaPush: true,
  pushVersion: '1.1',
  pushMeddelande: 'Nu kan du skapa konto',
  visaBanderoll: false,
  annonseringUtc: null,
  annonseradUtc: null,
  pushSkickaVid: 'Lansering',
  createdAt: '2026-09-01T00:00:00Z',
  visaVadArNytt: true,
  version: '1.1',
} as Uppdatering

const KOMMANDE: Uppdatering = {
  ...BAS,
  id: 'b',
  titel: 'Ämnen och Just nu',
  publicerad: false,
  schemalagdPubliceringUtc: '2026-12-20T07:00:00Z',
  version: '1.2',
  pushVersion: '1.2',
  pushMeddelande: null,
}

const UTKAST: Uppdatering = {
  ...BAS,
  id: 'c',
  titel: 'Halvfärdig',
  publicerad: false,
  skickaPush: false,
}

function loggRad(rubrik: string, detalj: string, tid = '2026-09-15T06:00:00Z'): LoggPost {
  return {
    id: rubrik + detalj,
    tid,
    vem: 'System',
    aktörTyp: 'System',
    typ: 'Push',
    rubrik,
    detalj,
    status: 'OK',
    ångrad: false,
    arkiverad: false,
    test: false,
  } as LoggPost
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
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={qc}>
      <AdminUppdateringar />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  sättSkärm(true)
  vi.mocked(api.fetchAdminUppdateringar).mockReset().mockResolvedValue([BAS, KOMMANDE, UTKAST])
  vi.mocked(logg.fetchAdminActivityLog)
    .mockReset()
    .mockResolvedValue({
      rader: [
        loggRad(
          'Push skickad automatiskt — Ny version 1.1',
          '14 mottagare (Logga in och skapa konto)',
        ),
      ],
      totalt: 1,
      sammanfattning: { ingestor: 0, fel: 0, varningar: 0 },
    })
  vi.mocked(push.fetchNyVersionMottagare).mockReset().mockResolvedValue(14)
  vi.mocked(push.sendNewVersionNotice).mockReset().mockResolvedValue({ sent: 14 })
})
afterEach(() => vi.unstubAllGlobals())

describe('Uppdateringar på mobil', () => {
  it('visar filter med antal och lägger kommande först', async () => {
    rendera()
    expect(await screen.findByRole('button', { name: 'Alla 3' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Schemalagda 1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Utkast 1' })).toBeInTheDocument()
    const rubriker = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(rubriker.slice(0, 3)).toEqual(['Kommande', 'Publicerade', 'Utkast'])
    expect(screen.queryByText('Totalt')).toBeNull()
  })

  it('filtret Schemalagda visar bara det som väntar på sin lanseringstid', async () => {
    rendera()
    await userEvent.click(await screen.findByRole('button', { name: 'Schemalagda 1' }))
    expect(screen.getByText('Ämnen och Just nu')).toBeInTheDocument()
    expect(screen.queryByText('Logga in och skapa konto')).toBeNull()
    expect(screen.queryByText('Push utan uppdatering')).toBeNull()
  })

  it('ett tryck öppnar detaljbladet med "push skickad" från Aktivitetsloggen', async () => {
    rendera()
    await userEvent.click(await screen.findByRole('button', { name: /Logga in och skapa konto/ }))
    const blad = await screen.findByRole('dialog')
    await waitFor(() => expect(blad).toHaveTextContent(/Skickad .* · 14 enheter/))
    expect(within(blad).getByRole('button', { name: 'Redigera' })).toBeInTheDocument()
    expect(within(blad).getByRole('button', { name: 'Skicka push igen…' })).toBeInTheDocument()
  })

  it('en schemalagd uppdatering säger när pushen går ut', async () => {
    rendera()
    await userEvent.click(await screen.findByRole('button', { name: /Ämnen och Just nu/ }))
    const blad = await screen.findByRole('dialog')
    expect(blad).toHaveTextContent(/Skickas vid lanseringen/)
    expect(within(blad).getByRole('button', { name: 'Skicka push…' })).toBeInTheDocument()
  })

  it('pushen från en uppdatering är förifylld och loggas på uppdateringen', async () => {
    rendera()
    await userEvent.click(await screen.findByRole('button', { name: /Logga in och skapa konto/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Skicka push igen…' }))
    const blad = await screen.findByRole('dialog')
    expect(within(blad).getByPlaceholderText('T.ex. 1.2')).toHaveValue('1.1')
    expect(within(blad).getByPlaceholderText('Vad är nytt, kort.')).toHaveValue(
      'Nu kan du skapa konto',
    )
    await userEvent.click(within(blad).getByRole('button', { name: 'Fortsätt' }))
    await userEvent.click(await within(blad).findByRole('button', { name: 'Skicka till 14' }))
    await waitFor(() =>
      expect(push.sendNewVersionNotice).toHaveBeenCalledWith(
        '1.1',
        'Nu kan du skapa konto',
        'Logga in och skapa konto',
      ),
    )
  })

  it('redigera på mobil: delarna är hopfällda med en sammanfattning', async () => {
    rendera()
    await userEvent.click(await screen.findByRole('button', { name: /Ämnen och Just nu/ }))
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Redigera' }),
    )
    const lansering = await screen.findByRole('button', { name: /^Lansering och push/ })
    expect(lansering).toHaveAttribute('aria-expanded', 'false')
    expect(lansering).toHaveTextContent('push på')
    expect(screen.getByRole('button', { name: /^Innehåll \(1 rad\)/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Visas för användare/ })).toHaveTextContent(
      'Vad är nytt-ruta på',
    )
    expect(screen.queryByText('Schemalägg lansering')).toBeNull()
  })

  it('lansering och push visar notisen och hur många som får den i dag', async () => {
    rendera()
    await userEvent.click(await screen.findByRole('button', { name: /Ämnen och Just nu/ }))
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Redigera' }),
    )
    await userEvent.click(await screen.findByRole('button', { name: /^Lansering och push/ }))
    expect(screen.getByText('Ny version: 1.2')).toBeInTheDocument()
    expect(await screen.findByText(/i dag 14 enheter/)).toBeInTheDocument()
    const text = screen.getByLabelText(/^Text · \d+ av 120 tecken/)
    await userEvent.type(text, 'Ämnen och Just nu')
    expect(screen.getByText('Ämnen och Just nu', { selector: 'p' })).toBeInTheDocument()
  })

  it('kunde loggen inte läsas står det, i stället för "inte skickad"', async () => {
    vi.mocked(logg.fetchAdminActivityLog).mockRejectedValue(new Error('500'))
    rendera()
    await userEvent.click(await screen.findByRole('button', { name: /Logga in och skapa konto/ }))
    const blad = await screen.findByRole('dialog')
    await waitFor(() => expect(blad).toHaveTextContent('Okänt, loggen kunde inte läsas'))
  })
})

describe('uppdateringStatus', () => {
  it('delar in i kommande, publicerade och utkast', () => {
    expect([BAS, KOMMANDE, UTKAST].map(kategori)).toEqual(['publicerad', 'schemalagd', 'utkast'])
    const { kommande, publicerade, utkast } = sorteraFörLista([UTKAST, BAS, KOMMANDE])
    expect([kommande[0].id, publicerade[0].id, utkast[0].id]).toEqual(['b', 'a', 'c'])
  })

  it('hittar senaste "Ny version"-push för rätt titel och struntar i annonseringen', () => {
    const rader = [
      loggRad(
        'Push skickad — Ny version 1.1',
        '3 mottagare (Logga in och skapa konto)',
        '2026-09-16T10:00:00Z',
      ),
      loggRad(
        'Push skickad automatiskt — Ny version 1.1',
        '14 mottagare (Logga in och skapa konto)',
      ),
      loggRad(
        'Push skickad automatiskt — Kommer 15 sep',
        '20 mottagare (Logga in och skapa konto)',
        '2026-09-17T10:00:00Z',
      ),
      loggRad('Push skickad — Ny version 9', '5 mottagare (Annan titel)', '2026-09-18T10:00:00Z'),
    ]
    expect(senastePushFör(BAS, rader)).toEqual({ tid: '2026-09-16T10:00:00Z', enheter: 3 })
    expect(senastePushFör(UTKAST, rader)).toBeNull()
  })
})
