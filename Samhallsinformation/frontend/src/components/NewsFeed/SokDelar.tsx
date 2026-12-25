import { useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../../context/AuthContext'
import { useFoljKallor } from '../../hooks/useFoljKallor'
import { gruppensAmne } from '../../lib/amnesMeny'
import { vyAdress } from '../../lib/datorvy'
import { delaVidTräff, läsSenasteSökningar, taBortSökning } from '../../lib/sok'
import type { Source } from '../../types'

// Delar av Sök som är lika på mobil och dator.

const SOKKORT =
  'rounded-xl border not-dark:bg-white dark:bg-slate-900 not-dark:border-slate-200 dark:border-slate-800'

/** Texten med de sökta orden markerade. */
export function Markerad({ text, sökt }: { text: string; sökt: string }) {
  return delaVidTräff(text, sökt).map((del, i) =>
    del.träff ? (
      <mark key={i} className="rounded-sm bg-violet-100 text-inherit">
        {del.text}
      </mark>
    ) : (
      del.text
    ),
  )
}

export type Sökfilter = 'alla' | 'händelser' | 'källor'

/** Alla, Händelser och Källor, med antalet i varje. */
export function Sökfilterknappar({
  valt,
  onVälj,
  händelser,
  källor,
}: {
  valt: Sökfilter
  onVälj: (filter: Sökfilter) => void
  händelser: number
  källor: number
}) {
  const val: [Sökfilter, string, number][] = [
    ['alla', 'Alla', händelser + källor],
    ['händelser', 'Händelser', händelser],
    ['källor', 'Källor', källor],
  ]
  return (
    <div role="group" aria-label="Visa" className="flex flex-wrap gap-2">
      {val.map(([filter, namn, antal]) => (
        <button
          key={filter}
          type="button"
          onClick={() => onVälj(filter)}
          aria-pressed={valt === filter}
          className={`px-3 py-[7px] rounded-full border text-[13px] font-semibold ${
            valt === filter
              ? 'bg-violet-600 border-violet-600 text-white'
              : 'not-dark:bg-white dark:bg-slate-900 not-dark:border-slate-200 dark:border-slate-700 text-slate-900'
          }`}
        >
          {namn} {antal.toLocaleString('sv-SE')}
        </button>
      ))}
    </div>
  )
}

/** Innan man skrivit något: de senaste sökningarna och några källor som förslag. */
export function Sökstart({ förslag, onSök }: { förslag: string[]; onSök: (ord: string) => void }) {
  const [senaste, setSenaste] = useState(läsSenasteSökningar)
  const rubrik = 'pt-4 pb-1.5 text-xs font-semibold text-slate-600'
  return (
    <>
      {senaste.length > 0 && (
        <section>
          <h2 className={rubrik}>Senaste sökningar</h2>
          <ul className={SOKKORT}>
            {senaste.map((ord) => (
              <li
                key={ord}
                className="flex border-t first:border-t-0 not-dark:border-slate-200 dark:border-slate-800"
              >
                <button
                  type="button"
                  onClick={() => onSök(ord)}
                  className="flex-1 min-w-0 min-h-11 pl-3.5 py-2.5 text-left text-[15px] font-medium break-words"
                >
                  {ord}
                </button>
                <button
                  type="button"
                  onClick={() => setSenaste(taBortSökning(ord))}
                  aria-label={`Ta bort ${ord}`}
                  className="shrink-0 w-11 text-slate-500"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {förslag.length > 0 && (
        <section>
          <h2 className={rubrik}>Förslag</h2>
          <div className="flex flex-wrap gap-2 pt-1">
            {förslag.map((namn) => (
              <button
                key={namn}
                type="button"
                onClick={() => onSök(namn)}
                className="px-3 py-[7px] rounded-full border text-[13px] font-semibold not-dark:bg-white dark:bg-slate-900 not-dark:border-slate-200 dark:border-slate-700"
              >
                {namn}
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  )
}

/** Källorna bland träffarna. Inloggade kan följa dem direkt. */
export function Källträffar({
  vy,
  källor,
  sökt,
}: {
  vy: 'mobil' | 'dator'
  källor: { namn: string; grupp: Source[] }[]
  sökt: string
}) {
  return (
    <ul className={SOKKORT}>
      {källor.map(({ namn, grupp }) => (
        <li
          key={namn}
          className="flex items-center border-t first:border-t-0 not-dark:border-slate-200 dark:border-slate-800"
        >
          <Link
            to={vyAdress({ typ: 'källa', namn })}
            className="flex-1 min-w-0 px-3.5 py-[13px] break-words hover:underline"
          >
            {vy === 'dator' && (
              <span className="block text-xs text-slate-500">Källa · {gruppensAmne(grupp)}</span>
            )}
            <span
              className={`block text-[15px] ${vy === 'dator' ? 'font-semibold' : 'font-medium'}`}
            >
              <Markerad text={namn} sökt={sökt} />
            </span>
            {vy === 'mobil' && (
              <span className="block mt-0.5 text-xs text-slate-600">{gruppensAmne(grupp)}</span>
            )}
          </Link>
          <Följknapp namn={namn} grupp={grupp} />
        </li>
      ))}
    </ul>
  )
}

function Följknapp({ namn, grupp }: { namn: string; grupp: Source[] }) {
  const { isLoggedIn } = useAuth()
  const { foljer, sattFoljer, redo, sparar, fel } = useFoljKallor()
  if (!isLoggedIn) return null
  const ids = grupp.map((s) => s.id)
  const följer = foljer(ids)
  return (
    <span className="shrink-0 flex flex-col items-end">
      <button
        type="button"
        onClick={() => sattFoljer(ids, !följer)}
        disabled={!redo || sparar}
        aria-pressed={följer}
        aria-label={`Följ ${namn}`}
        className="min-h-11 px-3.5 text-[13px] font-semibold text-violet-600 dark:text-violet-300 disabled:opacity-50"
      >
        {följer ? 'Följer' : 'Följ'}
      </button>
      {fel && (
        <span role="alert" className="px-3.5 pb-2 text-xs text-red-700 dark:text-red-300">
          Kunde inte sparas
        </span>
      )}
    </span>
  )
}
