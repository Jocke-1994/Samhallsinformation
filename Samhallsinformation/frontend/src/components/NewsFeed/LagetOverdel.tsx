import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchPlatsHandelser } from '../../api/platser'
import { useNu } from '../../hooks/useNu'
import { datumrubrik, dagensLäge, lägesrubrik, platsetikett } from '../../lib/laget'
import type { CanonicalEvent } from '../../types'

// Överst på startsidan på mobil i den nya designen (flaggan ny_design): datum,
// platsknapp, en rubrik som sammanfattar dagen och korten med dagens kritiska
// larm och viktiga händelser. En lugn dag visas bara rubriken.

// Fler viktiga än så visas inte som kort, så att flödet syns på skärmen.
const MAX_VIKTIGA = 3

function klockslag(iso: string): string {
  return new Date(iso).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' })
}

interface Props {
  /** Hela flödets händelser, nyast först. */
  händelser: CanonicalEvent[]
  /** Källans namn per sourceId. */
  källnamn: Record<number, string>
  /** Platserna som valts i platsfiltret. */
  platser: string[]
  /** Platsknappen visas bara när platsfiltret finns (flaggan flode_platsfilter). */
  visaPlatsknapp: boolean
  onVäljPlats: () => void
  onÖppna: (id: string) => void
  onVisaViktiga: () => void
}

export default function LagetOverdel({
  händelser,
  källnamn,
  platser,
  visaPlatsknapp,
  onVäljPlats,
  onÖppna,
  onVisaViktiga,
}: Props) {
  const nu = useNu()
  const platserNyckel = useMemo(() => [...platser].sort().join(','), [platser])
  // Samma nyckel som Platsfilter, så att svaret delas.
  const { data: sektioner } = useQuery({
    queryKey: ['platser-handelser', platserNyckel],
    queryFn: () => fetchPlatsHandelser(platser),
    enabled: platser.length > 0,
  })

  const läge = useMemo(() => {
    const platsernas = platser.length > 0 ? (sektioner?.flatMap((s) => s.handelser) ?? []) : null
    return dagensLäge(händelser, platsernas, new Date(nu))
  }, [händelser, sektioner, platser.length, nu])

  const viktiga = läge.viktiga.slice(0, MAX_VIKTIGA)
  const fler = läge.viktiga.length - viktiga.length
  const harKort = läge.kritiska.length > 0 || viktiga.length > 0

  return (
    <div className="md:hidden shrink-0">
      <header
        className={`bg-violet-600 dark:bg-violet-900 text-white px-4 pt-3.5 ${harKort ? 'pb-8' : 'pb-5'}`}
      >
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-semibold">{datumrubrik(new Date(nu))}</p>
          {visaPlatsknapp && (
            <button
              type="button"
              onClick={onVäljPlats}
              aria-label={`Plats: ${platsetikett(platser)}. Byt plats`}
              className="h-11 px-3.5 rounded-full bg-violet-700 dark:bg-violet-950 text-white text-[13px] font-semibold shrink-0"
            >
              {platsetikett(platser)} ▾
            </button>
          )}
        </div>
        <h1 className="text-2xl font-bold leading-tight tracking-tight mt-2">
          {lägesrubrik(läge, platser.length > 0)}
        </h1>
      </header>

      {harKort && (
        <section
          aria-label="Läget"
          className="relative -mt-[18px] mx-3 rounded-2xl overflow-hidden bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
        >
          {läge.kritiska.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => onÖppna(e.id)}
              className="block w-full text-left bg-red-700 text-white px-3.5 py-3 border-b border-red-800 last:border-b-0"
            >
              <span className="flex justify-between gap-2 text-xs font-semibold">
                <span>Kritisk · {källnamn[e.sourceId] ?? 'Okänd källa'}</span>
                <span>{klockslag(e.publishedAt)}</span>
              </span>
              <span className="block text-base font-bold leading-snug mt-0.5">{e.title}</span>
            </button>
          ))}
          {viktiga.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => onÖppna(e.id)}
              className="flex w-full items-center gap-2.5 text-left px-3.5 py-2.5 text-slate-900 dark:text-slate-100 border-b border-slate-200 dark:border-slate-700 last:border-b-0"
            >
              <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
              <span className="flex-1 min-w-0">
                <span className="block text-xs font-semibold text-amber-800 dark:text-amber-300">
                  Viktigt · {källnamn[e.sourceId] ?? 'Okänd källa'} · {klockslag(e.publishedAt)}
                </span>
                <span className="block text-sm font-semibold leading-snug mt-px">{e.title}</span>
              </span>
              <span aria-hidden="true" className="text-slate-500">
                ›
              </span>
            </button>
          ))}
          {fler > 0 && (
            <button
              type="button"
              onClick={onVisaViktiga}
              className="w-full px-3.5 py-3 text-left text-sm font-semibold text-violet-700 dark:text-violet-300"
            >
              Visa alla {läge.viktiga.length} viktiga
            </button>
          )}
        </section>
      )}
    </div>
  )
}
