import { describe, expect, it } from 'vitest'
import type { CanonicalEvent } from '../types'
import { slåIhop, type Händelsegrupp } from '../lib/ihopslagning'

// Skiva 5: regler bekräftade 2026-12-05 — minst 3, bara Bra att veta, samma
// källa + samma ort, inom en timme.

function ev(id: string, klocka: string, over: Partial<CanonicalEvent> = {}): CanonicalEvent {
  return {
    id,
    sourceId: 1,
    title: `Händelse ${id}`,
    content: 'x',
    publishedAt: `2026-12-08T${klocka}:00Z`,
    url: 'https://x.se',
    geography: 'Göteborg',
    severity: 'Bra att veta',
    isNational: false,
    ...over,
  }
}

const typer = (p: ReturnType<typeof slåIhop>) =>
  p.map((x) => (x.typ === 'grupp' ? `grupp:${x.händelser.map((e) => e.id).join(',')}` : x.event.id))

describe('slåIhop', () => {
  it('slår ihop 3 från samma källa och ort inom en timme, på den nyastes plats', () => {
    const lista = [
      ev('a', '09:05'),
      ev('x', '09:00', { sourceId: 2 }),
      ev('b', '08:40'),
      ev('c', '08:15'),
    ]
    const ut = slåIhop(lista)
    expect(typer(ut)).toEqual(['grupp:a,b,c', 'x'])
    const g = ut[0] as Händelsegrupp
    expect(g.senast).toBe('2026-12-08T09:05:00Z')
    expect(g.tidigast).toBe('2026-12-08T08:15:00Z')
    expect(g.geography).toBe('Göteborg')
  })

  it('två räcker inte', () => {
    expect(typer(slåIhop([ev('a', '09:05'), ev('b', '08:40')]))).toEqual(['a', 'b'])
  })

  it('Viktigt och Kritisk slås aldrig ihop, och bryter inte en grupp', () => {
    const lista = [
      ev('a', '09:05'),
      ev('v', '09:00', { severity: 'Viktigt' }),
      ev('b', '08:50'),
      ev('k', '08:45', { severity: 'Kritisk' }),
      ev('c', '08:30'),
    ]
    expect(typer(slåIhop(lista))).toEqual(['grupp:a,b,c', 'v', 'k'])
  })

  it('olika ort eller källa blir olika grupper', () => {
    const lista = [
      ev('a', '09:05'),
      ev('m1', '09:04', { geography: 'Mölndal' }),
      ev('b', '09:03'),
      ev('m2', '09:02', { geography: 'Mölndal' }),
      ev('c', '09:01'),
      ev('m3', '09:00', { geography: 'Mölndal' }),
      ev('s', '08:59', { sourceId: 2 }),
    ]
    expect(typer(slåIhop(lista))).toEqual(['grupp:a,b,c', 'grupp:m1,m2,m3', 's'])
  })

  it('en timme räknas från klustrets äldsta; den som ligger utanför börjar om', () => {
    const lista = [
      ev('a', '10:00'),
      ev('b', '09:30'), // mer än en timme efter 08:00: nytt kluster (bara 2)
      ev('c', '09:00'), // precis en timme efter 08:00: med
      ev('d', '08:59'),
      ev('e', '08:30'),
      ev('f', '08:00'),
    ]
    expect(typer(slåIhop(lista))).toEqual(['a', 'b', 'grupp:c,d,e,f'])
  })

  it('en ny händelse bygger på gruppen utan att byta id eller dela om äldre', () => {
    const före = [ev('b', '08:40'), ev('c', '08:20'), ev('d', '08:00')]
    const efter = [ev('a', '08:55'), ...före]
    const g1 = slåIhop(före)[0] as Händelsegrupp
    const g2 = slåIhop(efter)[0] as Händelsegrupp
    expect(g2.händelser.map((e) => e.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(g2.id).toBe(g1.id)
  })

  it('ordningen från servern spelar ingen roll för vilka som slås ihop', () => {
    const lista = [ev('b', '08:40'), ev('a', '09:05'), ev('c', '08:15')]
    const ut = slåIhop(lista)
    expect(typer(ut)).toEqual(['grupp:a,b,c'])
  })

  it('slår inte ihop över midnatt (gruppen ska stå under rätt datum)', () => {
    const lista = [
      ev('a', '00:10'),
      ev('b', '00:05'),
      { ...ev('c', '23:55'), publishedAt: new Date(2026, 11, 7, 23, 55).toISOString() },
      { ...ev('d', '23:40'), publishedAt: new Date(2026, 11, 7, 23, 40).toISOString() },
    ].map((e, i) =>
      i < 2 ? { ...e, publishedAt: new Date(2026, 11, 8, 0, i === 0 ? 10 : 5).toISOString() } : e,
    )
    expect(typer(slåIhop(lista))).toEqual(['a', 'b', 'c', 'd'])
  })

  it('händelser utan ort slås inte ihop', () => {
    const lista = [
      ev('a', '09:05', { geography: null }),
      ev('b', '09:00', { geography: null }),
      ev('c', '08:55', { geography: ' ' }),
    ]
    expect(typer(slåIhop(lista))).toEqual(['a', 'b', 'c'])
  })

  it('en undantagen händelse (push-djuplänk) står kvar för sig', () => {
    const lista = [ev('a', '09:05'), ev('b', '09:00'), ev('c', '08:55'), ev('d', '08:50')]
    expect(typer(slåIhop(lista, new Set(['b'])))).toEqual(['grupp:a,c,d', 'b'])
    expect(typer(slåIhop(lista.slice(0, 3), new Set(['b'])))).toEqual(['a', 'b', 'c'])
  })

  it('tom lista ger tom lista', () => {
    expect(slåIhop([])).toEqual([])
  })
})
