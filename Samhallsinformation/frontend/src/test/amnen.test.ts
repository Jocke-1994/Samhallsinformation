import { describe, expect, it } from 'vitest'
import { kortText, senasteText, platsförbehåll, tomLista, tomtKort } from '../lib/amnen'
import type { CanonicalEvent } from '../types'

const händelse = (title: string, extra: Partial<CanonicalEvent> = {}) =>
  ({
    id: title,
    title,
    sourceId: 1,
    geography: 'Kungälv',
    severity: 'Bra att veta',
    publishedAt: new Date(2026, 11, 23, 12).toISOString(),
    ...extra,
  }) as CanonicalEvent

describe('kortText', () => {
  it('räknar upp källans typer och korta rubriker, var och en en gång', () => {
    expect(
      kortText([
        händelse('23 december 12.00, Stöld, Kungälv', { eventType: 'Stöld' }),
        händelse('23 december 11.00, Stöld, Kungälv', { eventType: 'Stöld' }),
        händelse('Nedfallet träd'),
        händelse('En lång rubrik som inte får plats i en uppräkning'),
        händelse('Bärgning'),
        händelse('Olycka'),
      ]),
    ).toBe('Stöld, Nedfallet träd, Bärgning')
  })

  it('visar bara rubriken när den senaste är lång', () => {
    const lång = 'Julmarknaden flyttas till lördag på grund av vinden'
    expect(kortText([händelse(lång), händelse('Olycka')])).toBe(lång)
  })
})

it('senasteText visar den översta raden i listan, även när den är ihopslagen', () => {
  const tre = ['a', 'b', 'c'].map((t) => händelse(t, { eventType: 'Stöld' }))
  expect(senasteText(tre, true)).toBe('3 händelser: stöld')
  expect(senasteText(tre, false)).toBe('a')
})

describe('tomma ämnen', () => {
  const trafik = 'Trafik och resor'

  it('ber om ett län när bara kommuner är valda, eftersom trafiken inte har kommun', () => {
    expect(tomtKort(trafik, ['Kungälv'])).toBe('Välj ditt län för att se trafiken')
    expect(platsförbehåll(trafik, ['Kungälv'])).toContain('Välj ditt län')
  })

  it('säger att vädervarningar gäller län och att de till havs saknas', () => {
    expect(tomtKort('Väder och natur', ['Gävle'])).toBe('Inget för dina platser just nu')
    expect(tomtKort('Väder och natur', [])).toBe('Inget nytt i dag')
    expect(platsförbehåll('Väder och natur', ['Gävle'])).toContain('SMHI anger län')
    expect(platsförbehåll('Väder och natur', ['Gävle'])).toContain('till havs')
    expect(platsförbehåll('Väder och natur', [])).toBeNull()
  })

  it('säger annars att inget har hänt', () => {
    expect(tomtKort(trafik, [])).toBe('Inget nytt i dag')
    expect(tomtKort(trafik, ['Kungälv', 'Skåne län'])).toBe('Inget nytt i dag')
    expect(tomtKort('Polis och rätt', ['Kungälv'])).toBe('Inget nytt i dag')
    expect(platsförbehåll('Polis och rätt', ['Kungälv'])).toBeNull()
    expect(platsförbehåll(trafik, ['Skåne län'])).toBeNull()
    expect(tomLista(['Kungälv'])).toBe('Inget för Kungälv de senaste 30 dagarna.')
    expect(tomLista([])).toBe('Inga händelser hittades.')
  })
})
