import { useId, useState, type ReactNode } from 'react'
import { useFlags } from '../../context/FeatureFlagsContext'
import { postId, slåIhop, type Flödespost, type Händelsegrupp } from '../../lib/ihopslagning'
import { gällerSedanTidigare } from '../../lib/laget'
import { klockslag } from '../../lib/tid'
import {
  dagsetikett,
  delaIDagar,
  gruppText,
  ingress,
  kortTid,
  platsnamn,
} from '../../lib/tidslinje'
import type { CanonicalEvent } from '../../types'
import Allvarspill from '../NewsFeed/Allvarspill'
import { KORT } from './stil'

// Händelserna i mittkolumnen på dator: ett kort per dag med en rad per händelse.

interface RadProps {
  tid: string
  källa: string
  plats: string
  text: ReactNode
  ingress?: ReactNode
  allvar: CanonicalEvent['severity']
  onClick: () => void
  utfälld?: boolean
  styr?: string
  /** Knapp till höger om raden. */
  knapp?: ReactNode
  under?: ReactNode
}

export function Rad({
  tid,
  källa,
  plats,
  text,
  ingress,
  allvar,
  onClick,
  utfälld,
  styr,
  knapp,
  under,
}: RadProps) {
  return (
    <li className="border-b last:border-b-0 not-dark:border-slate-100 dark:border-slate-800">
      <div className="flex items-start transition-colors not-dark:hover:bg-slate-50 dark:hover:bg-slate-800/60">
        <button
          type="button"
          onClick={onClick}
          aria-expanded={utfälld}
          aria-controls={utfälld ? styr : undefined}
          className="flex-1 min-w-0 flex items-start gap-4 px-[18px] py-[13px] text-left"
        >
          <span className="w-11 shrink-0 pt-0.5 text-[13px] font-semibold text-slate-500">
            {tid}
          </span>
          <span className="flex-1 min-w-0">
            <span className="block text-xs text-slate-500">
              <span className="font-semibold text-slate-900">{källa}</span> · {plats}
            </span>
            <span className="block mt-0.5 text-[15px] font-semibold leading-snug text-slate-900 break-words hyphens-auto">
              {text}
            </span>
            {ingress && (
              <span className="mt-0.5 text-[13px] leading-snug text-slate-600 line-clamp-1">
                {ingress}
              </span>
            )}
          </span>
          <Allvarspill allvar={allvar} />
        </button>
        {knapp}
      </div>
      {under}
    </li>
  )
}

interface ListaProps {
  händelser: CanonicalEvent[]
  källnamn: Record<number, string>
  nu: number
  onÖppna: (id: string) => void
}

/**
 * Uppdelad på dagar. `iDag` när rubriken ovanför redan säger "i dag": då står äldre
 * varningar som fortfarande gäller överst, under en egen rubrik.
 */
export default function FlodeLista({
  händelser,
  källnamn,
  nu,
  onÖppna,
  iDag = false,
}: ListaProps & { iDag?: boolean }) {
  const flaggor = useFlags()
  const dagen = new Date(nu)
  const gäller = iDag ? händelser.filter((e) => gällerSedanTidigare(e, dagen)) : []
  const övriga = händelser.filter((e) => !gäller.includes(e))
  const poster: Flödespost[] = flaggor.flode_ihopslagning
    ? slåIhop(övriga)
    : övriga.map((event) => ({ typ: 'händelse' as const, event }))

  const enRad = (e: CanonicalEvent, tid = klockslag(e.publishedAt)) => (
    <Rad
      key={e.id}
      tid={tid}
      källa={källnamn[e.sourceId] ?? 'Okänd källa'}
      plats={platsnamn(e)}
      text={e.title}
      ingress={ingress(e)}
      allvar={e.severity}
      onClick={() => onÖppna(e.id)}
    />
  )

  const dagar = delaIDagar(poster, dagen).map((dag) => (
    <section key={dag.nyckel} aria-label={dag.etikett}>
      {!(iDag && gäller.length === 0 && dag.etikett === 'I dag') && (
        <h2 className="mt-4 mb-2 text-[13px] font-semibold text-slate-500">{dag.etikett}</h2>
      )}
      <ul className={`${KORT} overflow-hidden`}>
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
  ))

  return (
    <>
      {gäller.length > 0 && (
        <section aria-label="Gäller fortfarande">
          <h2 className="mt-4 mb-2 text-[13px] font-semibold text-slate-500">Gäller fortfarande</h2>
          <ul className={`${KORT} overflow-hidden`}>
            {gäller.map((e) => enRad(e, kortTid(e.publishedAt, dagen)))}
          </ul>
        </section>
      )}
      {dagar}
    </>
  )
}

/** Flera småhändelser från samma källa och ort. Ett klick visar dem en och en. */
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
    <Rad
      tid={klockslag(grupp.senast)}
      källa={källa}
      plats={grupp.geography}
      text={gruppText(grupp)}
      allvar="Bra att veta"
      onClick={() => setÖppen((v) => !v)}
      utfälld={öppen}
      styr={id}
      under={
        öppen && (
          <ul id={id} className="pl-[60px] not-dark:bg-slate-50 dark:bg-slate-950">
            {grupp.händelser.map((e) => enRad(e))}
          </ul>
        )
      }
    />
  )
}

/** Sparade händelser: dagen i stället för klockslaget, och en knapp för att ta bort. */
export function SparadLista({
  händelser,
  källnamn,
  nu,
  onÖppna,
  onTaBort,
}: ListaProps & { onTaBort: (id: string) => void }) {
  const dag = (iso: string) => {
    const etikett = dagsetikett(iso, new Date(nu))
    return etikett.startsWith('I ')
      ? etikett.toLowerCase()
      : new Date(iso).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short' })
  }
  return (
    <ul className={`${KORT} overflow-hidden`}>
      {händelser.map((e) => (
        <Rad
          key={e.id}
          tid={dag(e.publishedAt)}
          källa={källnamn[e.sourceId] ?? 'Okänd källa'}
          plats={platsnamn(e)}
          text={e.title}
          ingress={ingress(e)}
          allvar={e.severity}
          onClick={() => onÖppna(e.id)}
          knapp={
            <button
              type="button"
              onClick={() => onTaBort(e.id)}
              aria-label={`Ta bort ${e.title} från Sparat`}
              className="shrink-0 px-4 py-3 text-[13px] font-semibold text-violet-600 hover:underline"
            >
              Ta bort
            </button>
          }
        />
      ))}
    </ul>
  )
}
