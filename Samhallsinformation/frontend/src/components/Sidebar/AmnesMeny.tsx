import { useId, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchAmnen } from '../../api/sources'
import { fetchUserSources } from '../../api/userSources'
import { useAnvandare } from '../../hooks/useAnvandare'
import { anvandarKallorNyckel } from '../../lib/queryNycklar'
import type { Source } from '../../types'
import { grupperaPerAmne, gruppensAmne, matcharSok } from '../../lib/amnesMeny'
import SourceButton from './SourceButton'

// Skiva 3 (flaggan meny_amnen): källorna listas under sina ämnen i stället för
// en lång rad med en knapp per källa, så menyn håller även med 100+ källor.
// Inloggade ser sina egna källor (de de lagt till) överst.

interface Props {
  sourceGroups: Map<string, Source[]>
  /** Kortnamnen i användarens sparade ordning (samma som den gamla menyn). */
  ordning: string[]
  isLoggedIn: boolean
  aktivKalla: string | null
  onValjKalla: (shortName: string) => void
}

export default function AmnesMeny({
  sourceGroups,
  ordning,
  isLoggedIn,
  aktivKalla,
  onValjKalla,
}: Props) {
  const idPrefix = useId()
  const anvandare = useAnvandare()
  const [sok, setSok] = useState('')
  // Ämnen användaren själv fällt ut eller ihop; övriga följer standardläget.
  const [valt, setValt] = useState<Record<string, boolean>>({})

  const { data: amnen = [] } = useQuery({
    queryKey: ['amnen'],
    queryFn: fetchAmnen,
    staleTime: Infinity,
  })
  // Delar cache med Mina källor och den gamla menyns sortering: ingen extra fetch.
  const { data: prefs = [] } = useQuery({
    queryKey: anvandarKallorNyckel(anvandare),
    queryFn: fetchUserSources,
    enabled: isLoggedIn,
  })

  const minaKallor = useMemo(() => {
    if (!isLoggedIn) return []
    const tillagda = new Set(prefs.filter((p) => p.isActive).map((p) => p.sourceId))
    return ordning.filter((k) => sourceGroups.get(k)?.some((s) => tillagda.has(s.id)))
  }, [isLoggedIn, prefs, ordning, sourceGroups])

  const perAmne = useMemo(() => grupperaPerAmne(sourceGroups, amnen), [sourceGroups, amnen])

  // Ämnet med den valda källan är alltid utfällt, så att man ser var man är.
  const aktivtAmne = aktivKalla ? gruppensAmne(sourceGroups.get(aktivKalla)) : null
  const arOppet = (amne: string) => valt[amne] ?? amne === aktivtAmne

  function vaxla(amne: string) {
    setValt((fore) => ({ ...fore, [amne]: !arOppet(amne) }))
  }

  const kallknapp = (kortnamn: string, indrag = false) => (
    <div key={kortnamn} className={indrag ? 'pl-3' : undefined}>
      <SourceButton
        label={kortnamn}
        active={aktivKalla === kortnamn}
        onClick={() => onValjKalla(kortnamn)}
      />
    </div>
  )

  const traffar = sok.trim()
    ? [...sourceGroups.keys()]
        .filter((k) => matcharSok(k, sourceGroups.get(k)!, sok))
        .sort((a, b) => a.localeCompare(b, 'sv'))
    : null

  return (
    <div className="flex flex-col gap-0.5">
      <label className="flex items-center gap-2 mx-1 mb-2 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus-within:ring-2 focus-within:ring-violet-400">
        <svg
          className="w-4 h-4 shrink-0 text-slate-500"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="7" />
          <path strokeLinecap="round" d="M20 20l-3.5-3.5" />
        </svg>
        <input
          type="search"
          value={sok}
          onChange={(e) => setSok(e.target.value)}
          placeholder="Sök källa eller ämne"
          aria-label="Sök källa eller ämne"
          className="flex-1 min-w-0 bg-transparent text-[13px] text-slate-700 dark:text-slate-200 placeholder:text-slate-500 outline-none"
        />
      </label>

      {traffar ? (
        traffar.length > 0 ? (
          traffar.map((k) => kallknapp(k))
        ) : (
          <p className="px-3 py-2 text-[13px] text-slate-500">
            Inga källor matchar ”{sok.trim()}”.
          </p>
        )
      ) : (
        <>
          {minaKallor.length > 0 && (
            <>
              <p className="px-3 pt-3 pb-1 text-[11px] font-bold text-slate-500 uppercase tracking-widest">
                Mina källor
              </p>
              {minaKallor.map((k) => kallknapp(k))}
            </>
          )}

          <p className="px-3 pt-3 pb-1 text-[11px] font-bold text-slate-500 uppercase tracking-widest">
            Ämnen
          </p>
          {perAmne.map(({ amne, kortnamn }) => {
            const oppet = arOppet(amne)
            const listId = `${idPrefix}-${amne}`
            return (
              <div key={amne}>
                <button
                  type="button"
                  onClick={() => vaxla(amne)}
                  aria-expanded={oppet}
                  aria-controls={listId}
                  className={`w-full text-left px-3 py-2 rounded-lg text-[13px] flex items-center gap-2 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 ${
                    oppet
                      ? 'font-semibold text-slate-800 dark:text-slate-100'
                      : 'font-medium text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <svg
                    className={`w-3 h-3 shrink-0 text-slate-400 transition-transform ${oppet ? '' : '-rotate-90'}`}
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2.5}
                    aria-hidden="true"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                  </svg>
                  <span className="flex-1 truncate">{amne}</span>
                  <span className="text-[11px] font-normal text-slate-500">
                    <span className="sr-only">, </span>
                    {kortnamn.length}
                    <span className="sr-only"> {kortnamn.length === 1 ? 'källa' : 'källor'}</span>
                  </span>
                </button>
                {oppet && (
                  <div
                    id={listId}
                    className="ml-4 border-l border-slate-200 dark:border-slate-700 flex flex-col gap-0.5"
                  >
                    {kortnamn.map((k) => kallknapp(k, true))}
                  </div>
                )}
              </div>
            )
          })}
        </>
      )}
    </div>
  )
}
