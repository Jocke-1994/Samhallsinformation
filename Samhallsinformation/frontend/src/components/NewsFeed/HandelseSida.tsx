import { useEffect } from 'react'
import { Link } from 'react-router'
import type { CanonicalEvent } from '../../types'
import { useAuth } from '../../context/AuthContext'
import { useFlags } from '../../context/FeatureFlagsContext'
import { useSavedEvents } from '../../context/SavedEventsContext'
import { useHändelseÅtgärder } from '../../hooks/useHandelseAtgarder'
import { dagsetikett, platsnamn } from '../../lib/tidslinje'
import { klockslag } from '../../lib/tid'
import { markAsRead } from '../../services/readState'
import { extraheraPolisenOmrade, extraheraPolisenTyp } from '../Profile/MinaKallor/kallorUtils'
import Allvarspill from './Allvarspill'
import HandelseText from './HandelseText'
import PrenumerationsKlocka from './PrenumerationsKlocka'
import SparaKnapp from './SparaKnapp'

// En händelse på egen sida i den nya designen, på mobil och i mittkolumnen på
// dator. Texten är källans egen.

const ALLVARSTEXT: Partial<Record<CanonicalEvent['severity'], string>> = {
  Kritisk: 'text-red-700 dark:text-red-300',
  Viktigt: 'text-amber-800 dark:text-amber-300',
}

interface Props {
  event: CanonicalEvent
  källa: string
  nu: number
  vy?: 'mobil' | 'dator'
  /** Källans ämne, som länk till ämnets händelser (dator). */
  ämne?: { namn: string; adress: string }
}

export default function HandelseSida({ event, källa, nu, vy = 'mobil', ämne }: Props) {
  const { isLoggedIn } = useAuth()
  const flaggor = useFlags()
  const { sparade, lage: sparatLage, toggleSparad } = useSavedEvents()
  const { länkDöd, kollaLänk, dela, delaFeedback } = useHändelseÅtgärder(event)
  const dator = vy === 'dator'

  useEffect(() => markAsRead(event.id), [event.id])

  const dag = dagsetikett(event.publishedAt, new Date(nu)).toLowerCase()
  const polisenTyp = extraheraPolisenTyp(event.eventType)
  const polisenOmrade = extraheraPolisenOmrade(event.geography)
  const kanBevakas =
    isLoggedIn &&
    källa === 'Polisen' &&
    flaggor.kallor_polisen_filter &&
    !!(polisenTyp || polisenOmrade)

  const knapp = `px-4 font-semibold flex items-center justify-center ${
    dator ? 'min-h-10 rounded-[10px] text-sm' : 'min-h-12 rounded-xl text-[15px]'
  }`
  const knappLugn = `${knapp} bg-violet-100 text-violet-600 dark:text-violet-200 disabled:opacity-50`

  return (
    <article
      className={
        dator
          ? 'mt-3 px-6 py-5 rounded-[14px] border not-dark:bg-white dark:bg-slate-900 not-dark:border-slate-200 dark:border-slate-800'
          : 'p-4'
      }
    >
      <div className="flex items-center justify-between gap-3">
        <p className={`${dator ? 'text-[13px]' : 'text-xs'} text-slate-600`}>
          {!dator && ALLVARSTEXT[event.severity] && (
            <span className={`font-semibold ${ALLVARSTEXT[event.severity]}`}>
              {event.severity} ·{' '}
            </span>
          )}
          <span className="font-semibold text-slate-900">{källa}</span> · {platsnamn(event)} · {dag}{' '}
          {klockslag(event.publishedAt)}
        </p>
        <div className="flex items-center gap-2 shrink-0">
          {kanBevakas && (
            <PrenumerationsKlocka
              polisenTyp={polisenTyp}
              polisenOmrade={polisenOmrade}
              mode="allt"
            />
          )}
          {dator && <Allvarspill allvar={event.severity} />}
        </div>
      </div>
      <h2
        className={`font-bold leading-tight break-words hyphens-auto ${dator ? 'text-2xl mt-2 mb-2.5' : 'text-[22px] mt-1.5 mb-2.5'}`}
      >
        {event.title}
      </h2>
      {ämne && (
        <p className="mb-2.5 text-[13px] text-slate-600">
          Ämne:{' '}
          <Link to={ämne.adress} className="font-semibold text-violet-600 hover:underline">
            {ämne.namn}
          </Link>
        </p>
      )}
      <HandelseText
        content={event.content}
        klass="text-[15px] leading-[1.6] text-slate-900 break-words max-w-[640px]"
      />
      <p className="mt-2 text-xs text-slate-600">Text från {källa}</p>
      {länkDöd && (
        <p role="status" className="mt-3 text-xs text-slate-600">
          Originalsidan finns inte längre hos {källa}. Texten ovan är vad vi sparade.
        </p>
      )}
      <div className={`flex flex-wrap mt-4 ${dator ? 'gap-2.5' : 'gap-2'}`}>
        <a
          href={event.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={kollaLänk}
          // Långa källnamn får knappen att bli högre, inte att spricka.
          className={`${knapp} py-1.5 text-center leading-tight hyphens-auto bg-violet-600 text-white ${dator ? '' : 'flex-1'}`}
        >
          Läs hos {källa} ↗
        </a>
        {flaggor.flode_sparat && (
          <SparaKnapp
            klass={knappLugn}
            inloggad={isLoggedIn}
            sparad={sparade.has(event.id)}
            // Listan över sparade är okänd: ett tryck vore en gissning.
            okänt={sparatLage !== 'klar'}
            onVäxla={() => toggleSparad(event.id)}
          />
        )}
        {flaggor.flode_dela && (
          <button type="button" onClick={dela} className={knappLugn}>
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
