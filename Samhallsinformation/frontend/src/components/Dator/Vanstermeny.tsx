import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { fetchAmnen } from '../../api/sources'
import { useAuth } from '../../context/AuthContext'
import { useFlags } from '../../context/FeatureFlagsContext'
import { grupperaPerAmne } from '../../lib/amnesMeny'
import { vyAdress, vyNamn, type Datorvy } from '../../lib/datorvy'
import { isSektionSynlig } from '../../lib/featureFlags'
import type { Source } from '../../types'
import { FeedbackModal } from '../Feedback/FeedbackButton'
import { RAM, YTA } from './stil'
import Utseende from './Utseende'

interface Props {
  /** null när ingen lista är vald, till exempel när en händelse är öppen. */
  vald: Datorvy | null
  källgrupper: Map<string, Source[]>
  /** Händelser i dag per ämne. */
  antal: Record<string, number>
  platser: string[]
  onVäljPlats?: () => void
}

const RUBRIK = 'px-3 pt-[18px] pb-1.5 text-xs font-semibold text-slate-500'
const TILLÄGG = 'block w-full px-3 py-[7px] text-left font-semibold text-violet-600 hover:underline'
const OM = 'block w-full px-3 py-1.5 text-left text-[13px] text-slate-600 hover:underline'

/** Menyn till vänster på dator: flöden, ämnen och platser, och längst ner om sajten. */
export default function Vanstermeny({ vald, källgrupper, antal, platser, onVäljPlats }: Props) {
  const { isLoggedIn } = useAuth()
  const flaggor = useFlags()
  const [feedback, setFeedback] = useState(false)
  const { data: ämnen = [] } = useQuery({
    queryKey: ['amnen'],
    queryFn: fetchAmnen,
    staleTime: Infinity,
  })
  const perÄmne = useMemo(() => grupperaPerAmne(källgrupper, ämnen), [källgrupper, ämnen])
  const valdAdress = vald && vyAdress(vald)

  const länk = (vy: Datorvy, höjd: string, siffra?: number) => {
    const aktiv = vyAdress(vy) === valdAdress
    return (
      <Link
        key={vyAdress(vy)}
        to={vyAdress(vy)}
        aria-current={aktiv ? 'page' : undefined}
        className={`flex justify-between items-baseline gap-2 px-3 rounded-lg ${höjd} ${
          aktiv
            ? 'bg-violet-100 text-violet-700 font-semibold'
            : 'text-slate-700 not-dark:hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
      >
        <span className="min-w-0 break-words">{vyNamn(vy)}</span>
        {!!siffra && (
          <span className={`text-xs ${aktiv ? '' : 'text-slate-500'}`}>
            <span aria-hidden="true">{siffra}</span>
            <span className="sr-only">{`, ${siffra} i dag`}</span>
          </span>
        )}
      </Link>
    )
  }

  return (
    <nav
      aria-label="Meny"
      className={`w-60 shrink-0 flex flex-col border-r text-sm px-3 pt-5 pb-3 ${YTA} ${RAM}`}
    >
      <div className="flex-1 min-h-0 overflow-y-auto">
        {isLoggedIn && länk({ typ: 'mitt' }, 'py-[9px]')}
        {länk({ typ: 'alla' }, 'py-[9px]')}
        {isLoggedIn && flaggor.flode_sparat && länk({ typ: 'sparat' }, 'py-[9px]')}

        {perÄmne.length > 0 && (
          <h2 className={RUBRIK}>
            <Link
              to={vyAdress({ typ: 'ämnen' })}
              aria-current={vald?.typ === 'ämnen' ? 'page' : undefined}
              className={`hover:underline ${vald?.typ === 'ämnen' ? 'text-violet-700' : ''}`}
            >
              Ämnen
            </Link>
          </h2>
        )}
        {perÄmne.map(({ amne }) => länk({ typ: 'ämne', namn: amne }, 'py-[7px]', antal[amne]))}
        {flaggor.alla_kallor && (
          <Link to="/kallor" className={TILLÄGG}>
            Alla källor
          </Link>
        )}

        {onVäljPlats && (
          <>
            <h2 className={RUBRIK}>{platser.length > 1 || isLoggedIn ? 'Platser' : 'Plats'}</h2>
            {platser.map((namn) => länk({ typ: 'plats', namn }, 'py-[7px]'))}
            <button type="button" onClick={onVäljPlats} className={TILLÄGG}>
              {platser.length === 0
                ? '+ Välj plats'
                : isLoggedIn
                  ? '+ Lägg till plats'
                  : 'Byt plats'}
            </button>
          </>
        )}
      </div>

      <div className={`shrink-0 mt-2 pt-2 border-t ${RAM}`}>
        {!isLoggedIn && <Utseende klass={OM} />}
        {isLoggedIn && isSektionSynlig('support', flaggor) && (
          <Link to="/profil?section=support" className={OM}>
            Hjälp och vanliga frågor
          </Link>
        )}
        <button type="button" onClick={() => setFeedback(true)} className={OM}>
          Lämna feedback
        </button>
        <Link to="/uppdateringar" className={OM}>
          Nyheter i SI
        </Link>
        <Link to="/om" className={OM}>
          Om Samhällsinformation
        </Link>
        <Link to="/villkor" className={OM}>
          Villkor och cookies
        </Link>
      </div>
      <FeedbackModal open={feedback} onClose={() => setFeedback(false)} />
    </nav>
  )
}
