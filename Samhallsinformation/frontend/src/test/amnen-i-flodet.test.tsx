import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { CanonicalEvent } from '../types'

// Skiva 2: med flode_amnen visas källans ämne efter källnamnet och kantfärgen
// följer allvaret. Utan flaggan är kortet som förut (färg per källa, inget ämne).

const flaggor = { flode_amnen: true }

vi.mock('../api/events', () => ({ checkEventLinkStatus: vi.fn(), logEventShare: vi.fn() }))
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ isLoggedIn: false }) }))
vi.mock('../context/SavedEventsContext', () => ({
  useSavedEvents: () => ({ sparade: new Set<string>(), lage: 'klar', toggleSparad: vi.fn() }),
}))
vi.mock('../context/FeatureFlagsContext', () => ({ useFlags: () => flaggor }))
vi.mock('../services/readState', () => ({ markAsRead: vi.fn() }))

const { default: NewsItem } = await import('../components/NewsFeed/NewsItem')

function händelse(severity: CanonicalEvent['severity']): CanonicalEvent {
  return {
    id: 'evt-1',
    // Polisen har en egen källfärg (blå) när flaggan är av.
    sourceId: 1,
    title: 'Trafikolycka, flera fordon',
    content: 'Text.',
    publishedAt: '2026-12-06T08:42:00Z',
    url: 'https://polisen.se/x',
    geography: 'Göteborg',
    severity,
    isNational: false,
  }
}

function kort() {
  return screen.getByText('Trafikolycka, flera fordon').closest('[class*="border-l-4"]')!
}

beforeEach(() => {
  flaggor.flode_amnen = true
})

describe('ämnen i flödet', () => {
  it('visar ämnet efter källnamnet och kantfärg efter allvar', () => {
    render(
      <NewsItem
        event={händelse('Viktigt')}
        isRead={false}
        sourceName="Polisen"
        sourceAmne="Polis och rätt"
      />,
    )
    expect(screen.getByText('· Polis och rätt')).toBeInTheDocument()
    expect(kort().className).toContain('border-l-amber-400')
    expect(kort().className).not.toContain('border-l-blue-500')
  })

  it('Kritisk får röd kant även från en källa med egen färg', () => {
    render(
      <NewsItem
        event={händelse('Kritisk')}
        isRead={false}
        sourceName="Polisen"
        sourceAmne="Polis och rätt"
      />,
    )
    expect(kort().className).toContain('border-l-red-500')
  })

  it('utan flaggan: källans färg och inget ämne', () => {
    flaggor.flode_amnen = false
    render(
      <NewsItem
        event={händelse('Viktigt')}
        isRead={false}
        sourceName="Polisen"
        sourceAmne="Polis och rätt"
      />,
    )
    expect(screen.queryByText('· Polis och rätt')).not.toBeInTheDocument()
    expect(kort().className).toContain('border-l-blue-500')
  })

  it('visar inget ämne på en enskild källas sida (källnamnet visas inte där)', () => {
    render(<NewsItem event={händelse('Viktigt')} isRead={false} sourceAmne="Polis och rätt" />)
    expect(screen.queryByText('· Polis och rätt')).not.toBeInTheDocument()
  })
})
