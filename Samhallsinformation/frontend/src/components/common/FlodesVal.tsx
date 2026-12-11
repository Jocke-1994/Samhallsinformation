import { useId, useRef, useState, type ReactNode } from 'react'
import type { Source } from '../../types'
import { flodesNamn } from '../../lib/floden'

// Kryssrutor för en grupps flöden (flaggan flode_val, skiss 2026-12-09).
// Bockas det sista flödet ur frågar rutan först, eftersom man då slutar följa
// gruppen (beslut 3b). Används på Alla källor och i profilen.
export default function FlodesVal({
  kortnamn,
  floden,
  aktiva,
  lasd,
  onVaxla,
  onSlutaFolja,
  bekraftaText,
  bekraftaKnapp,
  underFlode,
}: {
  kortnamn: string
  floden: Source[]
  aktiva: ReadonlySet<number>
  lasd: boolean
  onVaxla: (sourceId: number, pa: boolean) => void
  onSlutaFolja: () => void
  bekraftaText: string
  bekraftaKnapp: string
  underFlode?: (s: Source) => ReactNode
}) {
  // Flödet vars kryssruta öppnade frågan; den får fokus tillbaka efteråt.
  const [bekrafta, setBekrafta] = useState<number | null>(null)
  const fokusera = useRef<number | null>(null)
  const rubrikId = useId()
  const antalPa = floden.filter((s) => aktiva.has(s.id)).length

  function vaxla(s: Source) {
    if (lasd) return
    const pa = aktiva.has(s.id)
    if (pa && antalPa === 1) {
      setBekrafta(s.id)
      return
    }
    onVaxla(s.id, !pa)
  }

  function stang() {
    fokusera.current = bekrafta
    setBekrafta(null)
  }

  if (bekrafta !== null) {
    return (
      <div
        role="alertdialog"
        aria-labelledby={rubrikId}
        className="rounded-xl border border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-950/40 p-3 flex flex-col gap-2.5"
      >
        <p id={rubrikId} className="text-[13px] text-red-900 dark:text-red-200">
          {bekraftaText}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              // Medan något annat sparas står frågan kvar, så att klicket inte
              // försvinner utan att något händer.
              if (lasd) return
              setBekrafta(null)
              onSlutaFolja()
            }}
            aria-disabled={lasd || undefined}
            className="min-h-9 rounded-lg aria-disabled:opacity-60 aria-disabled:cursor-wait bg-red-600 hover:bg-red-700 px-3 text-[13px] font-semibold text-white"
          >
            {bekraftaKnapp}
          </button>
          <button
            type="button"
            autoFocus
            onClick={stang}
            className="min-h-9 rounded-lg border border-slate-300 bg-white dark:bg-slate-900 dark:border-slate-600 px-3 text-[13px] font-semibold text-slate-700 dark:text-slate-200"
          >
            Behåll
          </button>
        </div>
      </div>
    )
  }

  return (
    <fieldset aria-busy={lasd || undefined} className="m-0 border-0 p-0 flex flex-col gap-0.5">
      <legend className="mb-1 p-0 text-xs text-slate-600 dark:text-slate-300">
        Visa i Mitt flöde och skicka push för:
        <span className="sr-only"> {kortnamn}</span>
      </legend>
      {floden.map((s) => {
        const pa = aktiva.has(s.id)
        return (
          <div key={s.id} className="flex flex-col">
            <label
              className={`flex items-start gap-3 min-h-[52px] sm:min-h-11 py-2 sm:py-1.5 px-1 rounded-lg ${
                lasd ? 'cursor-wait' : 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700/40'
              }`}
            >
              <input
                type="checkbox"
                checked={pa}
                onChange={() => vaxla(s)}
                aria-disabled={lasd || undefined}
                ref={(el) => {
                  if (el && fokusera.current === s.id) {
                    fokusera.current = null
                    el.focus()
                  }
                }}
                className="mt-0.5 h-5 w-5 sm:h-[18px] sm:w-[18px] shrink-0 accent-violet-600"
              />
              <span className="flex flex-col gap-px min-w-0">
                <span
                  className={`text-[15px] sm:text-sm font-medium ${
                    pa ? 'text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {flodesNamn(s)}
                </span>
                {s.flodeExempel && (
                  <span className="text-xs italic text-slate-600 dark:text-slate-300 break-words">
                    T.ex. ”{s.flodeExempel}”
                  </span>
                )}
              </span>
            </label>
            {pa && underFlode?.(s)}
          </div>
        )
      })}
    </fieldset>
  )
}
