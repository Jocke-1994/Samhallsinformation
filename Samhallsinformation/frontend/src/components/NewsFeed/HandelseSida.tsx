import { useEffect } from 'react'
import type { CanonicalEvent } from '../../types'
import { useAuth } from '../../context/AuthContext'
import { useFlags } from '../../context/FeatureFlagsContext'
import { useSavedEvents } from '../../context/SavedEventsContext'
import { useHändelseÅtgärder } from '../../hooks/useHandelseAtgarder'
import { dagsetikett, platsnamn } from '../../lib/tidslinje'
import { markAsRead } from '../../services/readState'
import HandelseText from './HandelseText'

// En händelse på egen sida på mobil i den nya designen. Texten är källans egen.

const KNAPP = 'h-12 px-3.5 rounded-xl text-[15px] font-semibold flex items-center justify-center'
const KNAPP_LUGN = `${KNAPP} bg-violet-100 text-violet-600 dark:text-violet-200 disabled:opacity-50`

const ALLVARSTEXT: Partial<Record<CanonicalEvent['severity'], string>> = {
  Kritisk: 'text-red-700 dark:text-red-300',
  Viktigt: 'text-amber-800 dark:text-amber-300',
}

interface Props {
  event: CanonicalEvent
  källa: string
  nu: number
}

export default function HandelseSida({ event, källa, nu }: Props) {
  const { isLoggedIn } = useAuth()
  const flaggor = useFlags()
  const { sparade, lage: sparatLage, toggleSparad } = useSavedEvents()
  const { länkDöd, kollaLänk, dela, delaFeedback } = useHändelseÅtgärder(event)
  const ärSparad = sparade.has(event.id)

  useEffect(() => markAsRead(event.id), [event.id])

  const dag = dagsetikett(event.publishedAt, new Date(nu))
  const tid = new Date(event.publishedAt).toLocaleTimeString('sv-SE', {
    hour: '2-digit',
    minute: '2-digit',
  })

  return (
    <article className="p-4">
      <p className="text-xs text-slate-600">
        {ALLVARSTEXT[event.severity] && (
          <span className={`font-semibold ${ALLVARSTEXT[event.severity]}`}>
            {event.severity} ·{' '}
          </span>
        )}
        <span className="font-semibold text-slate-900">{källa}</span> · {platsnamn(event)} ·{' '}
        {dag.toLowerCase()} {tid}
      </p>
      <h2 className="mt-1.5 mb-2.5 text-[22px] font-bold leading-tight break-words">
        {event.title}
      </h2>
      <HandelseText
        content={event.content}
        klass="text-[15px] leading-[1.55] text-slate-900 break-words"
      />
      <p className="mt-2 text-xs text-slate-600">Text från {källa}</p>
      {länkDöd && (
        <p role="status" className="mt-3 text-xs text-slate-600">
          Originalsidan finns inte längre hos {källa}. Texten ovan är vad vi sparade.
        </p>
      )}
      <div className="flex gap-2 mt-3.5">
        <a
          href={event.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={kollaLänk}
          className={`${KNAPP} flex-1 text-center bg-violet-600 text-white`}
        >
          Läs hos {källa} ↗
        </a>
        {flaggor.flode_sparat && isLoggedIn && (
          <button
            type="button"
            onClick={() => toggleSparad(event.id)}
            // Listan över sparade är okänd: ett tryck vore en gissning.
            disabled={sparatLage !== 'klar'}
            aria-pressed={ärSparad}
            className={KNAPP_LUGN}
          >
            {ärSparad ? 'Sparad' : 'Spara'}
          </button>
        )}
        {flaggor.flode_dela && (
          <button type="button" onClick={dela} className={KNAPP_LUGN}>
            Dela
          </button>
        )}
      </div>
      <p role="status" className="mt-2 text-xs font-medium text-slate-600">
        {delaFeedback}
      </p>
    </article>
  )
}
