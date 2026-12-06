import { useId, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { fetchAmnen } from '../../api/sources'
import { fetchUserSources } from '../../api/userSources'
import { useAnvandare } from '../../hooks/useAnvandare'
import { anvandarKallorNyckel } from '../../lib/queryNycklar'
import type { Source } from '../../types'
import {
  flyttaInomDelmangd,
  foljerGrupp,
  grupperaPerAmne,
  gruppensAmne,
  matcharSok,
} from '../../lib/amnesMeny'
import SourceButton from './SourceButton'
import SortableSourceButton from './SortableSourceButton'
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  verticalListSortingStrategy,
  arrayMove,
  sortableKeyboardCoordinates,
} from '@dnd-kit/sortable'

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
  /** Sparar en ny helordning (samma som den gamla menyns drag och släpp). */
  sparaOrdning: (ordning: string[]) => void
  /** Länken till sidan Alla källor (flaggan alla_kallor); utelämnad = ingen länk. */
  onOppnaAllaKallor?: () => void
}

export default function AmnesMeny({
  sourceGroups,
  ordning,
  isLoggedIn,
  aktivKalla,
  onValjKalla,
  sparaOrdning,
  onOppnaAllaKallor,
}: Props) {
  const idPrefix = useId()
  const anvandare = useAnvandare()
  const [sok, setSok] = useState('')
  const [sorteraAktiv, setSorteraAktiv] = useState(false)
  // Ämnen användaren själv fällt ut eller ihop; övriga följer standardläget.
  const [valt, setValt] = useState<Record<string, boolean>>({})

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } }),
    // Tangentbord: mellanslag på handtaget lyfter, piltangenter flyttar.
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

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
    return ordning.filter((k) =>
      foljerGrupp(
        (sourceGroups.get(k) ?? []).map((s) => s.id),
        tillagda,
      ),
    )
  }, [isLoggedIn, prefs, ordning, sourceGroups])

  // Med en eller ingen källa finns inget att sortera (och ingen knapp att stänga med).
  const sorterar = sorteraAktiv && minaKallor.length > 1

  const perAmne = useMemo(() => grupperaPerAmne(sourceGroups, amnen), [sourceGroups, amnen])

  // Ämnet med den valda källan fälls ut, så att man ser var man är. Väljs en
  // ny källa glöms ett tidigare eget val för dess ämne, så att den syns.
  const aktivGrupp = aktivKalla ? sourceGroups.get(aktivKalla) : undefined
  const aktivtAmne = aktivGrupp ? gruppensAmne(aktivGrupp) : null
  // Bara ett byte till en annan källa räknas: att gå till profilsidan och
  // tillbaka (vald källa null → samma igen) ska inte ångra ett eget val.
  const [forraAktiv, setForraAktiv] = useState(aktivKalla)
  if (aktivKalla !== null && aktivKalla !== forraAktiv) {
    setForraAktiv(aktivKalla)
    if (aktivtAmne && aktivtAmne in valt) {
      const { [aktivtAmne]: _glomt, ...ovriga } = valt
      void _glomt
      setValt(ovriga)
    }
  }
  const arOppet = (amne: string) => valt[amne] ?? amne === aktivtAmne

  function sorteraMina(event: DragEndEvent) {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const nyMina = arrayMove(
      minaKallor,
      minaKallor.indexOf(String(active.id)),
      minaKallor.indexOf(String(over.id)),
    )
    sparaOrdning(flyttaInomDelmangd(ordning, nyMina))
  }

  function valj(kortnamn: string) {
    // Sökningen töms: på mobil ligger menyn kvar och ska visa allt nästa gång.
    setSok('')
    onValjKalla(kortnamn)
  }

  function vaxla(amne: string) {
    setValt((fore) => ({ ...fore, [amne]: !(fore[amne] ?? amne === aktivtAmne) }))
  }

  const kallknapp = (kortnamn: string, indrag = false) => (
    <div key={kortnamn} className={indrag ? 'pl-3' : undefined}>
      <SourceButton
        label={kortnamn}
        active={aktivKalla === kortnamn}
        onClick={() => valj(kortnamn)}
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
              <div className="flex items-center justify-between px-3 pt-3 pb-1">
                <p className="text-[11px] font-bold text-slate-500 uppercase tracking-widest">
                  Mina källor
                </p>
                {minaKallor.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setSorteraAktiv(!sorterar)}
                    aria-pressed={sorterar}
                    aria-label={sorterar ? 'Klar med sortering' : 'Sortera mina källor'}
                    title={sorterar ? 'Klar med sortering' : 'Sortera mina källor'}
                    className={`p-1 rounded transition-colors ${sorterar ? 'text-violet-600' : 'text-slate-400 hover:text-slate-600'}`}
                  >
                    <svg
                      className="w-3.5 h-3.5"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2.5}
                      aria-hidden="true"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M8 7l4-4 4 4M16 17l-4 4-4-4"
                      />
                    </svg>
                  </button>
                )}
              </div>
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={sorteraMina}
              >
                <SortableContext items={minaKallor} strategy={verticalListSortingStrategy}>
                  {minaKallor.map((k) => (
                    <SortableSourceButton
                      key={k}
                      shortName={k}
                      sorteraAktiv={sorterar}
                      active={aktivKalla === k}
                      onClick={() => valj(k)}
                    />
                  ))}
                </SortableContext>
              </DndContext>
            </>
          )}

          {perAmne.length > 0 && (
            <p className="px-3 pt-3 pb-1 text-[11px] font-bold text-slate-500 uppercase tracking-widest">
              Ämnen
            </p>
          )}
          {perAmne.map(({ amne, kortnamn }, i) => {
            const oppet = arOppet(amne)
            // Index, inte ämnesnamnet: ett id får inte innehålla mellanslag.
            const listId = `${idPrefix}-amne-${i}`
            return (
              <div key={amne}>
                <button
                  type="button"
                  onClick={() => vaxla(amne)}
                  aria-expanded={oppet}
                  aria-controls={oppet ? listId : undefined}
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

      {onOppnaAllaKallor && (
        <Link
          to="/kallor"
          onClick={onOppnaAllaKallor}
          className="mt-3 mx-1 rounded-lg border border-dashed border-violet-300 dark:border-violet-700 px-3 py-2.5 text-center text-[13px] font-semibold text-violet-700 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-slate-800"
        >
          Bläddra bland alla {sourceGroups.size} källor
        </Link>
      )}
    </div>
  )
}
