import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { AdminUserDto } from '../api/adminUsers'
import { MOBIL_FRAGA } from '../hooks/useArMobil'

// Support-inbox och Användare på mobil (under 640 px): kort i stället för
// tabell. I tabellen klipptes status, roll och datum bort på en 360 px telefon.

const ANNA: AdminUserDto = {
  id: 'u-anna',
  name: 'Anna Andersson',
  email: 'anna@example.com',
  role: 'Support',
  isActive: true,
  suspendedAt: null,
  suspendedReason: null,
  suspensionReminderAt: null,
  suspensionReminderNote: null,
  authProvider: 'password',
  createdAt: '2026-01-01T00:00:00Z',
  deletedAt: null,
  deletionScheduledAt: null,
}

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ aktivVy: 'Admin', email: 'admin@example.com' }),
}))
vi.mock('../api/adminUsers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/adminUsers')>()),
  fetchAdminUsers: async () => [ANNA],
  fetchUserNotifications: async () => [],
  fetchAdminUserSavedEvents: async () => [],
  fetchAdminUserPolisenBevakningar: async () => [],
  fetchAdminUserNotificationLog: async () => [],
  fetchAdminUserSettingLog: async () => [],
  fetchAdminUserSources: async () => [],
  fetchAdminUserPushSettings: async () => ({
    pushEnabled: true,
    pushNyaHandelser: true,
    pushNyVersion: true,
    enheter: [],
  }),
}))
const ÄRENDE = {
  id: 't1',
  ticketNumber: 7,
  subject: 'Kan inte logga in',
  category: 'Tekniskt fel',
  status: 'Öppet',
  channel: 'arendehantering',
  isArchived: false,
  contactName: 'Bertil',
  contactEmail: 'bertil@example.com',
  assignedToName: null,
  assignedToUserId: null,
  createdAt: '2026-09-01T10:00:00Z',
  updatedAt: '2026-09-01T10:00:00Z',
  lastUserMessageAt: '2026-09-01T10:00:00Z',
  lastViewedAt: null,
}
vi.mock('../api/support', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/support')>()),
  fetchAdminTickets: async () => [ÄRENDE],
  fetchAdminTicket: async () => ({
    ticket: { ...ÄRENDE, createdByName: null },
    messages: [],
    scheduledActions: [],
  }),
  fetchAgents: async () => [],
  fetchSupportNotifications: async () => [],
}))
vi.mock('../api/activityLog', () => ({ createActivityLogEntry: vi.fn() }))
vi.mock('../api/events', () => ({ checkEventLinkStatus: vi.fn() }))
vi.mock('../api/eventSearch', () => ({ searchEvents: vi.fn() }))

const { default: Anvandare } = await import('../components/Admin/Anvandare')
const { default: SupportInbox } = await import('../components/Admin/SupportInbox')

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

function rendera(element: React.ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={queryClient}>{element}</QueryClientProvider>)
}

beforeEach(() => sättSkärm(true))
afterEach(() => vi.unstubAllGlobals())

describe('Support-inbox på mobil', () => {
  it('visar ärendet som ett kort med status, avsändare och ålder, utan tabell', async () => {
    rendera(<SupportInbox />)
    const kort = await screen.findByRole('button', { name: /Kan inte logga in/ })
    expect(kort).toHaveTextContent('SUP-0007')
    expect(kort).toHaveTextContent('Öppet')
    expect(kort).toHaveTextContent('Bertil')
    expect(kort).toHaveTextContent(/\d+ d/)
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('ett tryck öppnar ärendet', async () => {
    rendera(<SupportInbox />)
    await userEvent.click(await screen.findByRole('button', { name: /Kan inte logga in/ }))
    expect(await screen.findByRole('button', { name: 'Stäng ärendet' })).toBeInTheDocument()
  })

  it('på dator är det fortfarande en tabell', async () => {
    sättSkärm(false)
    rendera(<SupportInbox />)
    expect(await screen.findByRole('table')).toBeInTheDocument()
  })
})

describe('Användare på mobil', () => {
  it('visar användaren som ett kort med roll och status, utan tabell', async () => {
    rendera(<Anvandare />)
    const kort = await screen.findByRole('button', { name: /Anna Andersson/ })
    expect(kort).toHaveTextContent('anna@example.com')
    expect(kort).toHaveTextContent('Support')
    expect(kort).toHaveTextContent('Aktiv')
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('ett tryck öppnar detaljpanelen', async () => {
    rendera(<Anvandare />)
    await userEvent.click(await screen.findByRole('button', { name: /Anna Andersson/ }))
    expect(await screen.findByRole('button', { name: 'Stäng' })).toBeInTheDocument()
    expect(screen.getByText('Åtgärder')).toBeInTheDocument()
  })
})
