import { useId, useState } from 'react'
import type { Händelsegrupp } from '../../lib/ihopslagning'
import { useFlags } from '../../context/FeatureFlagsContext'
import NewsItem from './NewsItem'

interface Props {
  grupp: Händelsegrupp
  readMap: Record<string, boolean>
  sourceName?: string
  sourceShortName?: string
  sourceAmne?: string
  viewMode: 'allt' | 'mitt'
}

function tid(iso: string): string {
  return new Date(iso).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' })
}

/**
 * En rad för flera småhändelser från samma källa och ort (skiva 5). Bara antal,
 * källa, ort och tidsspann är gruppens egna — händelserna själva visas
 * oförändrade när den fälls ut. Rubriken värderar inte (inte "mindre"
 * händelser): systemet tolkar inte källans innehåll (CLAUDE.md).
 */
export default function Handelsegrupp({
  grupp,
  readMap,
  sourceName,
  sourceShortName,
  sourceAmne,
  viewMode,
}: Props) {
  const flaggor = useFlags()
  const [öppen, setÖppen] = useState(false)
  const listId = useId()
  const antal = grupp.händelser.length
  const tidsspann =
    tid(grupp.tidigast) === tid(grupp.senast)
      ? tid(grupp.senast)
      : `${tid(grupp.tidigast)}–${tid(grupp.senast)}`

  return (
    <div
      data-testid="handelsegrupp"
      className="rounded-xl border border-slate-200 dark:border-slate-700 border-l-4 border-l-sky-300 bg-slate-50 dark:bg-slate-800/60 shadow-sm"
    >
      <div className="px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300">
            Bra att veta
          </span>
          <p className="flex-1 min-w-0 text-sm font-medium text-slate-900 dark:text-white leading-snug">
            {antal} händelser i {grupp.geography}
          </p>
          <button
            type="button"
            onClick={() => setÖppen((v) => !v)}
            aria-expanded={öppen}
            aria-controls={öppen ? listId : undefined}
            className="shrink-0 border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 rounded-full px-3 py-1 text-xs font-semibold text-violet-600 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-slate-600 transition-colors"
          >
            {öppen ? 'Dölj' : `Visa alla ${antal}`}
          </button>
        </div>
        <div className="flex items-center gap-2 mt-1 flex-wrap text-xs text-slate-400 dark:text-slate-500">
          {sourceName && <span className="shrink-0">{sourceName}</span>}
          {sourceName && flaggor.flode_amnen && sourceAmne && (
            <span className="shrink-0">· {sourceAmne}</span>
          )}
          <span className="shrink-0">{tidsspann}</span>
        </div>
      </div>

      {öppen && (
        <div
          id={listId}
          className="flex flex-col gap-1.5 px-2 pb-2 pt-1 border-t border-slate-200 dark:border-slate-700"
        >
          {grupp.händelser.map((e) => (
            <NewsItem
              key={e.id}
              event={e}
              isRead={!!readMap[e.id]}
              sourceName={sourceName}
              sourceShortName={sourceShortName}
              sourceAmne={sourceAmne}
              viewMode={viewMode}
            />
          ))}
        </div>
      )}
    </div>
  )
}
