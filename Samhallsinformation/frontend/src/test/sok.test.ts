import { beforeEach, describe, expect, it } from 'vitest'
import { QueryClient } from '@tanstack/react-query'
import { rensaAnvandardata } from '../lib/queryRensning'
import { läsVy, vyAdress, type Datorvy } from '../lib/datorvy'
import {
  SENASTE_SOKNINGAR_NYCKEL,
  delaVidTräff,
  läsSenasteSökningar,
  sparaSökning,
  sökKällor,
  sökförbehåll,
  sökförslag,
  taBortSökning,
  träffrad,
} from '../lib/sok'
import { kortTid } from '../lib/tidslinje'
import type { CanonicalEvent, Source } from '../types'

const markerat = (text: string, sökt: string) =>
  delaVidTräff(text, sökt)
    .map((d) => (d.träff ? `[${d.text}]` : d.text))
    .join('')

const händelse = (title: string, content: string) => ({ title, content }) as CanonicalEvent

const källa = (shortName: string, amne: string, id: number) =>
  ({ id, shortName, name: shortName, amne, isActive: true }) as Source
const KÄLLOR = new Map(
  [
    källa('Trafikverket', 'Trafik och resor', 1),
    källa('SMHI', 'Väder och natur', 2),
    källa('Kungälv', 'Kommun och region', 3),
    källa('Ale', 'Kommun och region', 4),
  ].map((k) => [k.shortName, [k]]),
)

describe('markeringen', () => {
  it('hittar alla ord, oavsett stora och små bokstäver', () => {
    expect(markerat('Vägarbete på E6, vägarbete igen', 'vägarbete')).toBe(
      '[Vägarbete] på E6, [vägarbete] igen',
    )
    expect(markerat('Brand i Öckerö', 'öckerö brand')).toBe('[Brand] i [Öckerö]')
  })

  it('tar tecken med särskild betydelse som vanliga tecken', () => {
    expect(markerat('Risk 100% (hög)', '% (hög)')).toBe('Risk 100[%] [(hög)]')
    expect(markerat('Olycka', '.')).toBe('Olycka')
    expect(markerat('Olycka', ' ')).toBe('Olycka')
  })
})

describe('raden under rubriken', () => {
  it('visar källans text där ordet står, när det inte finns i rubriken', () => {
    const lång = 'Körfältet är avstängt en längre tid på grund av en olycka med flera bilar.'
    expect(träffrad(händelse('Störning i trafiken på E6 söderut', lång), 'bilar')).toBe(
      '… grund av en olycka med flera bilar.',
    )
    expect(träffrad(händelse('Störning i trafiken på E6 söderut', lång), 'körfältet')).toBe(lång)
  })

  it('visar annars samma rad som i flödet', () => {
    expect(träffrad(händelse('Olycka', 'Två bilar.'), 'olycka')).toBe('Två bilar.')
    expect(träffrad(händelse('En lång rubrik om en olycka', 'Text.'), 'polisen')).toBeNull()
  })
})

it('tiden är ett klockslag i dag och annars dagen', () => {
  const nu = new Date(2026, 11, 23, 15)
  const tid = (månad: number, dag: number) => new Date(2026, månad, dag, 9, 5).toISOString()
  expect(kortTid(tid(11, 23), nu)).toBe('09:05')
  expect(kortTid(tid(11, 22), nu)).toBe('i går')
  expect(kortTid(tid(11, 15), nu)).toBe('15 dec')
  expect(kortTid(tid(10, 30), nu)).toBe('30 nov')
})

describe('källor', () => {
  it('hittas på namn och ämne, och alla ord måste stämma', () => {
    const namn = (sökt: string) => sökKällor(KÄLLOR, sökt).map((k) => k.namn)
    expect(namn('trafik')).toEqual(['Trafikverket'])
    expect(namn('kommun')).toEqual(['Ale', 'Kungälv'])
    expect(namn('kommun kungälv')).toEqual(['Kungälv'])
    expect(namn('trafik kungälv')).toEqual([])
    expect(namn('')).toEqual([])
  })

  it('förslagen är en källa per ämne', () => {
    expect(sökförslag(KÄLLOR, ['Väder och natur', 'Hälsa och vård', 'Kommun och region'])).toEqual([
      'SMHI',
      'Ale',
    ])
  })
})

it('säger vad som kan saknas för platserna', () => {
  expect(sökförbehåll([])).toBeNull()
  // Ett valt län betyder inte att trafiken för de andra platserna är med.
  for (const platser of [['Kungälv'], ['Skåne län'], ['Kungälv', 'Skåne län']])
    expect(sökförbehåll(platser)).toMatch(/^Trafik .* vädervarningar/)
})

describe('senaste sökningar', () => {
  beforeEach(() => localStorage.clear())

  it('sparar de fem senaste, utan dubbletter, och går att ta bort', () => {
    for (const ord of ['a', 'b', 'c', 'd', 'e', 'f']) sparaSökning(ord)
    expect(sparaSökning('C')).toEqual(['C', 'f', 'e', 'd', 'b'])
    taBortSökning('f')
    expect(läsSenasteSökningar()).toEqual(['C', 'e', 'd', 'b'])
  })

  it('försvinner med den som loggar ut', () => {
    sparaSökning('a')
    rensaAnvandardata(new QueryClient())
    expect(läsSenasteSökningar()).toEqual([])
  })

  it('klarar trasigt innehåll', () => {
    localStorage.setItem(SENASTE_SOKNINGAR_NYCKEL, '{"a":1}')
    expect(läsSenasteSökningar()).toEqual([])
    localStorage.setItem(SENASTE_SOKNINGAR_NYCKEL, 'trasigt')
    expect(läsSenasteSökningar()).toEqual([])
  })
})

it.each<Datorvy>([
  { typ: 'sök', ord: '', helaLandet: false },
  { typ: 'sök', ord: '100% & mer', helaLandet: false },
  { typ: 'sök', ord: 'snö', helaLandet: true },
])('adressen läses tillbaka som samma sökning: %o', (vy) => {
  expect(läsVy(new URLSearchParams(vyAdress(vy).slice(2)), null, false)).toEqual(vy)
})
