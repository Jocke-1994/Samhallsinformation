import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { fetchPlatsHandelser } from '../api/platser'
import Platsfilter from '../components/NewsFeed/Platsfilter'
import { VALDA_PLATSER_NYCKEL } from '../lib/laget'
import type { CanonicalEvent } from '../types'

vi.mock('../api/platser', () => ({
  fetchPlatskatalog: vi.fn(async () => []),
  fetchPlatsHandelser: vi.fn(),
}))

// Testet gäller märket under händelsen, inte själva händelsen.
vi.mock('../components/NewsFeed/NewsItem', () => ({ default: () => null }))

const händelse = (geography: string) =>
  ({
    id: geography,
    sourceId: 10,
    title: 'Plötslig ishalka',
    content: 'Regn på frusna vägar.',
    url: 'https://example.test',
    publishedAt: '2026-12-26T08:37:02Z',
    geography,
    severity: 'Viktigt',
    isNational: false,
  }) as CanonicalEvent

beforeEach(() => {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })
  localStorage.setItem(VALDA_PLATSER_NYCKEL, JSON.stringify(['Gävle']))
})

it('säger bara "gäller hela" om ett helt län, inte om SMHI:s egna områden', async () => {
  vi.mocked(fetchPlatsHandelser).mockResolvedValue([
    {
      plats: 'Gävle',
      lan: 'Gävleborgs län',
      handelser: [
        händelse('Gävleborgs län'),
        händelse('Stora delar av södra Norrland'),
        händelse('Gävle'),
      ],
    },
  ])

  render(
    <QueryClientProvider client={new QueryClient()}>
      <Platsfilter sources={[]} />
    </QueryClientProvider>,
  )

  expect(await screen.findByText(/Länsvarning — gäller hela Gävleborgs län/)).toBeTruthy()
  expect(screen.getAllByText(/Länsvarning/)).toHaveLength(1)
})
