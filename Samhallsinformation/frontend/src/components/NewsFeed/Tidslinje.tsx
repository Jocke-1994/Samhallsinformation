import { useId, useState, type ReactNode } from 'react'
import type { CanonicalEvent } from '../../types'
import { postId, slåIhop, type Flödespost, type Händelsegrupp } from '../../lib/ihopslagning'
import { delaIDagar, gruppText, ingress, platsnamn } from '../../lib/tidslinje'
import { klockslag } from '../../lib/tid'
import { useFlags } from '../../context/FeatureFlagsContext'

// Tidslinjen på den nya startsidan på mobil: klockslag, prick och källans
// rubrik. Ett tryck öppnar händelsen.

const PRICK: Record<CanonicalEvent['severity'], string> = {
  Kritisk: 'w-3 h-3 bg-red-700 ring-[3px] ring-red-100 dark:ring-red-950',
  Viktigt: 'w-3 h-3 bg-amber-500 ring-[3px] ring-amber-100 dark:ring-amber-950',
  'Bra att veta': 'w-2.5 h-2.5 border-2 border-[#7f9fbd]',
}

const ALLVARSTEXT: Partial<Record<CanonicalEvent['severity'], string>> = {
  Kritisk: 'text-red-700 dark:text-red-300',
  Viktigt: 'text-amber-800 dark:text-amber-300',
}

interface RadProps {
  tid: string
  allvar: CanonicalEvent['severity']
  källa: string
  plats: string
  text: ReactNode
  ingress?: ReactNode
  onClick: () => void
  utfälld?: boolean
  styr?: string
  tillägg?: ReactNode
}

export function Tidslinjerad({
  tid,
  allvar,
  källa,
  plats,
  text,
  ingress,
  onClick,
  utfälld,
  styr,
  tillägg,
}: RadProps) {
  const linje = 'w-0.5 not-dark:bg-slate-200 dark:bg-slate-800'
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        aria-expanded={utfälld}
        aria-controls={utfälld ? styr : undefined}
        className="w-full grid grid-cols-[40px_14px_minmax(0,1fr)] gap-x-2.5 text-left"
      >
        <span className="pt-2.5 text-right text-[13px] font-semibold tracking-tight whitespace-nowrap text-slate-600">
          {tid}
        </span>
        <span aria-hidden="true" className="flex flex-col items-center">
          <span className={`${linje} h-[13px]`} />
          <span className={`${PRICK[allvar]} rounded-full shrink-0`} />
          <span className={`${linje} flex-1`} />
        </span>
        <span className="pt-2 pb-2.5 min-w-0">
          <span className="block text-xs text-slate-600">
            {ALLVARSTEXT[allvar] && (
              <span className={`font-semibold ${ALLVARSTEXT[allvar]}`}>{allvar} · </span>
            )}
            <span className="font-semibold text-slate-900">{källa}</span> · {plats}
          </span>
          <span className="block mt-0.5 text-[15px] font-medium leading-[1.3] text-slate-900 break-words hyphens-auto">
            {text}
          </span>
          {ingress && (
            <span className="mt-0.5 text-[13px] leading-snug text-slate-600 line-clamp-1">
              {ingress}
            </span>
          )}
        </span>
      </button>
      {tillägg}
    </li>
  )
}

interface Props {
  händelser: CanonicalEvent[]
  källnamn: Record<number, string>
  nu: number
  /**
   * På startsidan: finns kort ovanför heter dagens del "Mer från i dag", annars
   * "Från i dag". Utelämnad får i dag samma lilla rubrik som övriga dagar.
   */
  harKort?: boolean
  onÖppna: (id: string) => void
}

export default function Tidslinje({ händelser, källnamn, nu, harKort, onÖppna }: Props) {
  const flaggor = useFlags()
  const poster: Flödespost[] = flaggor.flode_ihopslagning
    ? slåIhop(händelser)
    : händelser.map((event) => ({ typ: 'händelse' as const, event }))

  const enRad = (e: CanonicalEvent) => (
    <Tidslinjerad
      key={e.id}
      tid={klockslag(e.publishedAt)}
      allvar={e.severity}
      källa={källnamn[e.sourceId] ?? 'Okänd källa'}
      plats={platsnamn(e)}
      text={e.title}
      ingress={ingress(e)}
      onClick={() => onÖppna(e.id)}
    />
  )

  return (
    <div className="pb-4">
      {delaIDagar(poster, new Date(nu)).map((dag) => (
        <section key={dag.nyckel} aria-label={dag.etikett}>
          {dag.etikett === 'I dag' && harKort !== undefined ? (
            <h2 className="px-4 pt-4 pb-1 text-[15px] font-bold text-slate-900">
              {harKort ? 'Mer från i dag' : 'Från i dag'}
            </h2>
          ) : (
            <h2 className="pl-[90px] pr-4 pt-2.5 pb-0.5 text-xs font-semibold text-slate-600">
              {dag.etikett}
            </h2>
          )}
          <ul className="px-4">
            {dag.poster.map((post) =>
              post.typ === 'grupp' ? (
                <Grupprad
                  key={postId(post)}
                  grupp={post}
                  källa={källnamn[post.sourceId] ?? 'Okänd källa'}
                  enRad={enRad}
                />
              ) : (
                enRad(post.event)
              ),
            )}
          </ul>
        </section>
      ))}
    </div>
  )
}

/** Flera småhändelser från samma källa och ort. Ett tryck visar dem en och en. */
function Grupprad({
  grupp,
  källa,
  enRad,
}: {
  grupp: Händelsegrupp
  källa: string
  enRad: (e: CanonicalEvent) => ReactNode
}) {
  const [öppen, setÖppen] = useState(false)
  const id = useId()
  return (
    <Tidslinjerad
      tid={klockslag(grupp.senast)}
      allvar="Bra att veta"
      källa={källa}
      plats={grupp.geography}
      text={gruppText(grupp)}
      onClick={() => setÖppen((v) => !v)}
      utfälld={öppen}
      styr={id}
      tillägg={
        öppen && (
          <ul id={id} className="bg-slate-100 dark:bg-slate-800 -mx-4 px-4">
            {grupp.händelser.map(enRad)}
          </ul>
        )
      }
    />
  )
}
