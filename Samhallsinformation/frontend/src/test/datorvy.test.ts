import { describe, expect, it } from 'vitest'
import {
  antalPerÄmne,
  dagsantal,
  läsVy,
  platserText,
  täckerHelaDagen,
  vyAdress,
  type Datorvy,
} from '../lib/datorvy'
import type { CanonicalEvent } from '../types'

const NU = new Date(2026, 11, 23, 15, 0)
const läs = (adress: string, inloggad = true) =>
  läsVy(new URLSearchParams(adress.split('?')[1] ?? ''), null, inloggad)

let nr = 0
const händelse = (dag: number, extra: Partial<CanonicalEvent> = {}) =>
  ({
    id: `h${++nr}`,
    severity: 'Bra att veta',
    publishedAt: new Date(2026, 11, dag, 9).toISOString(),
    sourceId: 1,
    geography: 'Kungälv',
    isNational: false,
    ...extra,
  }) as CanonicalEvent

describe('vyn i adressen', () => {
  it.each<Datorvy>([
    { typ: 'alla' },
    { typ: 'mitt' },
    { typ: 'sparat' },
    { typ: 'plats', namn: 'Upplands Väsby' },
    { typ: 'ämne', namn: 'Hälsa & vård' },
    { typ: 'källa', namn: 'SMHI' },
  ])('läses tillbaka som samma vy: %o', (vy) => {
    expect(läs(vyAdress(vy))).toEqual(vy)
  })

  it('ger besökare Alla händelser i stället för det som kräver konto', () => {
    expect(läs('/?vy=mitt', false)).toEqual({ typ: 'alla' })
    expect(läs('/?vy=sparat', false)).toEqual({ typ: 'alla' })
  })

  it('förstår valet från sidomenyn på andra sidor, men adressen går först', () => {
    const tom = new URLSearchParams()
    expect(läsVy(tom, { shortName: 'SMHI' }, false)).toEqual({ typ: 'källa', namn: 'SMHI' })
    expect(läsVy(tom, { viewMode: 'Mitt' }, true)).toEqual({ typ: 'mitt' })
    expect(läsVy(new URLSearchParams('amne=Trafik'), { shortName: 'SMHI' }, true)).toEqual({
      typ: 'ämne',
      namn: 'Trafik',
    })
  })
})

it('skriver platserna i löpande text', () => {
  expect(platserText([])).toBe('hela landet')
  expect(platserText(['Kungälv'])).toBe('Kungälv')
  expect(platserText(['Kungälv', 'Göteborg'])).toBe('Kungälv och Göteborg')
  expect(platserText(['A', 'B', 'C'])).toBe('A, B och C')
  expect(platserText(['A', 'B', 'C', 'D'])).toBe('dina 4 platser')
})

describe('antal', () => {
  const ämnen = { 1: 'Polis', 2: 'Livsmedel' }

  it('räknar bara i dag, och hela landet bara när ingen plats är vald', () => {
    const lista = [
      händelse(23),
      händelse(22),
      händelse(23, { sourceId: 2, geography: null as never, isNational: true }),
    ]
    expect(antalPerÄmne(lista, ämnen, true, NU)).toEqual({ Polis: 1 })
    expect(antalPerÄmne(lista, ämnen, false, NU)).toEqual({ Polis: 1, Livsmedel: 1 })
  })

  it('räknar samma kritiska larm en gång', () => {
    const larm = händelse(23, { severity: 'Kritisk' })
    expect(
      dagsantal([larm, händelse(23, { severity: 'Viktigt' }), händelse(23)], [larm], NU),
    ).toEqual({ kritisk: 1, viktigt: 1, övrigt: 1 })
  })

  it('vet när flödet inte räcker hela dagen', () => {
    expect(täckerHelaDagen([händelse(23), händelse(23)], 2, NU)).toBe(false)
    expect(täckerHelaDagen([händelse(23), händelse(22)], 2, NU)).toBe(true)
    expect(täckerHelaDagen([händelse(23)], 2, NU)).toBe(true)
  })
})
