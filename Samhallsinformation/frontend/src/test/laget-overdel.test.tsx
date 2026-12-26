import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { CanonicalEvent } from '../types'

// Startsidans överdel i den nya designen: rubriken sammanfattar dagens kritiska
// larm och viktiga händelser, korten visar dem, och en lugn dag blir bara en
// rad text. Kritiska larm gäller alla platser.

const {
  dagensLäge,
  lägesrubrik,
  platsetikett,
  datumrubrik,
  läsValdaPlatser,
  VALDA_PLATSER_NYCKEL,
} = await import('../lib/laget')
const { default: LagetOverdel } = await import('../components/NewsFeed/LagetOverdel')

const NU = new Date(2026, 11, 23, 15, 0)

function händelse(
  id: string,
  severity: CanonicalEvent['severity'],
  publishedAt: Date,
  title = `Händelse ${id}`,
): CanonicalEvent {
  return {
    id,
    title,
    severity,
    publishedAt: publishedAt.toISOString(),
    sourceId: 1,
  } as CanonicalEvent
}

const iDag = (h: number) => new Date(2026, 11, 23, h, 0)
const iGår = new Date(2026, 11, 22, 18, 0)

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NU)
})

describe('dagensLäge', () => {
  it('tar bara Kritisk och Viktigt från i dag, nyast först', () => {
    const läge = dagensLäge(
      [
        händelse('a', 'Viktigt', iDag(9)),
        händelse('b', 'Kritisk', iDag(14)),
        händelse('c', 'Viktigt', iDag(13)),
        händelse('d', 'Viktigt', iGår),
        händelse('e', 'Bra att veta', iDag(12)),
      ],
      null,
      NU,
    )
    expect(läge.kritiska.map((e) => e.id)).toEqual(['b'])
    expect(läge.viktiga.map((e) => e.id)).toEqual(['c', 'a'])
  })

  it('en varning är med tills den slutar gälla, oavsett när den publicerades', () => {
    const varning = (id: string, publicerad: Date, slutar: Date) => ({
      ...händelse(id, 'Viktigt', publicerad),
      gallerTill: slutar.toISOString(),
    })
    const läge = dagensLäge(
      [varning('gäller', iGår, iDag(18)), varning('slut', iDag(9), iDag(14))],
      null,
      NU,
    )
    expect(läge.viktiga.map((e) => e.id)).toEqual(['gäller'])
  })

  it('med valda platser kommer viktiga från platserna men kritiska från hela flödet', () => {
    const läge = dagensLäge(
      [händelse('k', 'Kritisk', iDag(10)), händelse('rikets', 'Viktigt', iDag(11))],
      [händelse('lokal', 'Viktigt', iDag(12)), händelse('lokal', 'Viktigt', iDag(12))],
      NU,
    )
    expect(läge.kritiska.map((e) => e.id)).toEqual(['k'])
    // Samma händelse kan finnas under två platser: den räknas en gång.
    expect(läge.viktiga.map((e) => e.id)).toEqual(['lokal'])
  })
})

describe('texterna', () => {
  it('rubriken böjs efter antal och säger till en lugn dag', () => {
    const e = händelse('x', 'Viktigt', iDag(9))
    expect(lägesrubrik({ kritiska: [e], viktiga: [e, e] }, false)).toBe(
      '1 kritiskt larm och 2 viktiga händelser i dag',
    )
    expect(lägesrubrik({ kritiska: [e, e], viktiga: [] }, false)).toBe('2 kritiska larm i dag')
    expect(lägesrubrik({ kritiska: [], viktiga: [e] }, false)).toBe('1 viktig händelse i dag')
    expect(lägesrubrik({ kritiska: [], viktiga: [] }, false)).toBe('Inga viktiga händelser i dag')
    expect(lägesrubrik({ kritiska: [], viktiga: [] }, true)).toBe(
      'Inga viktiga händelser för dina platser i dag',
    )
    // Inte hämtat är inte samma sak som att inget har hänt.
    expect(lägesrubrik({ kritiska: [], viktiga: [] }, true, 'laddar')).toMatch(/^Hämtar/)
    expect(lägesrubrik({ kritiska: [], viktiga: [] }, true, 'fel')).toMatch(/kunde inte hämta/)
  })

  it('platsknappen och datumet', () => {
    expect(platsetikett([])).toBe('Hela landet')
    expect(platsetikett(['Kungälv'])).toBe('Kungälv')
    expect(platsetikett(['Kungälv', 'Göteborg'])).toBe('Kungälv + 1')
    expect(datumrubrik(NU)).toBe('Onsdag 23 december')
  })

  it('läser valda platser och tål trasigt innehåll', () => {
    localStorage.setItem(VALDA_PLATSER_NYCKEL, JSON.stringify(['Kungälv', 3]))
    expect(läsValdaPlatser()).toEqual(['Kungälv'])
    localStorage.setItem(VALDA_PLATSER_NYCKEL, '{trasig')
    expect(läsValdaPlatser()).toEqual([])
  })
})

function rendera(händelser: CanonicalEvent[], platsstatus: 'klar' | 'fel' = 'klar') {
  const props = {
    läge: dagensLäge(händelser, null, NU),
    nu: NU.getTime(),
    källnamn: { 1: 'Krisinformation' },
    platser: [],
    platsstatus,
    visaPlatsknapp: true,
    onVäljPlats: vi.fn(),
    onÖppna: vi.fn(),
    onFörsökIgen: vi.fn(),
  }
  render(<LagetOverdel {...props} />)
  return props
}

describe('LagetOverdel', () => {
  it('visar rubrik, kort och öppnar en händelse vid tryck', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const props = rendera([
      händelse('k', 'Kritisk', iDag(14), 'Brand i industribyggnad'),
      händelse('v', 'Viktigt', iDag(13), 'Olycka på E6'),
    ])

    expect(
      screen.getByRole('heading', { name: '1 kritiskt larm och 1 viktig händelse i dag' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Onsdag 23 december')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Plats: Hela landet/ })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Brand i industribyggnad/ }))
    expect(props.onÖppna).toHaveBeenCalledWith('k')
  })

  it('en lugn dag finns inga kort, bara rubriken', () => {
    rendera([händelse('b', 'Bra att veta', iDag(10))])
    expect(
      screen.getByRole('heading', { name: 'Inga viktiga händelser i dag' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Läget' })).not.toBeInTheDocument()
  })

  it('visar högst tre viktiga och fäller ut resten på plats', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    rendera([1, 2, 3, 4, 5].map((h) => händelse(`v${h}`, 'Viktigt', iDag(h + 8))))
    expect(screen.getAllByRole('button', { name: /^Viktigt/ })).toHaveLength(3)
    await user.click(screen.getByRole('button', { name: 'Visa alla 5 viktiga' }))
    expect(screen.getAllByRole('button', { name: /^Viktigt/ })).toHaveLength(5)
    await user.click(screen.getByRole('button', { name: 'Visa färre' }))
    expect(screen.getAllByRole('button', { name: /^Viktigt/ })).toHaveLength(3)
  })

  it('går det inte att hämta platserna finns en knapp för att försöka igen', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const props = rendera([], 'fel')
    await user.click(screen.getByRole('button', { name: 'Försök igen' }))
    expect(props.onFörsökIgen).toHaveBeenCalled()
  })
})
