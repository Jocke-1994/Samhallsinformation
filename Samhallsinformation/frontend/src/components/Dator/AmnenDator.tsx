import { Link } from 'react-router'
import { useFlags } from '../../context/FeatureFlagsContext'
import type { useAmnenIDag } from '../../hooks/useAmnen'
import { senasteText, tomtKort } from '../../lib/amnen'
import { vyAdress } from '../../lib/datorvy'
import { kortTid } from '../../lib/tidslinje'
import { OkantListaMeddelande } from '../NewsFeed/FlodesLage'
import { KORT } from './stil'

interface Props {
  /** Ämnen som har källor, i menyns ordning. */
  ämnen: string[]
  iDag: ReturnType<typeof useAmnenIDag>
  platser: string[]
  nu: number
}

/** Alla ämnen i mittkolumnen på dator: antalet i dag och det senaste. */
export default function AmnenDator({ ämnen, iDag, platser, nu }: Props) {
  const flaggor = useFlags()
  return (
    <>
      {iDag.isError && !iDag.data && (
        <OkantListaMeddelande
          text="Vi kunde inte hämta dagens händelser just nu."
          onForsokIgen={() => void iDag.refetch()}
        />
      )}
      <ul className="grid grid-cols-2 max-[900px]:grid-cols-1 gap-3">
        {ämnen.map((namn) => {
          const rad = iDag.data?.find((ä) => ä.amne === namn)
          const senast = rad?.senaste[0] ?? rad?.helaLandet
          return (
            <li key={namn} className="min-w-0">
              <Link
                to={vyAdress({ typ: 'ämne', namn })}
                className={`${KORT} block h-full min-h-24 px-4 py-3.5 transition-colors not-dark:hover:border-slate-300 dark:hover:border-slate-700`}
              >
                <span className="flex items-start justify-between gap-3">
                  <span className="min-w-0 text-base font-bold break-words">{namn}</span>
                  {!!rad?.antal && (
                    <span className="shrink-0 px-2.5 py-[3px] rounded-full bg-violet-100 text-violet-700 text-xs font-semibold">
                      {rad.antal} i dag
                    </span>
                  )}
                </span>
                {senast ? (
                  <>
                    <span className="block mt-1.5 text-xs text-slate-500">
                      {rad?.senaste.length ? 'Senast' : 'Hela landet'}{' '}
                      {kortTid(senast.publishedAt, new Date(nu))}
                    </span>
                    <span className="text-sm font-semibold leading-snug line-clamp-2 break-words">
                      {senasteText(rad?.senaste ?? [], flaggor.flode_ihopslagning) || senast.title}
                    </span>
                  </>
                ) : (
                  <span className="block mt-1.5 text-sm text-slate-500">
                    {rad ? tomtKort(namn, platser) : iDag.isPending ? 'Hämtar...' : ''}
                  </span>
                )}
              </Link>
            </li>
          )
        })}
      </ul>
    </>
  )
}
