import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { useAmnenIDag } from '../../hooks/useAmnen'
import { kortText, kortÄmnesnamn, tomtKort } from '../../lib/amnen'
import { platserText, stor, vyAdress } from '../../lib/datorvy'
import { OkantListaMeddelande } from './FlodesLage'
import Flikhuvud from './Flikhuvud'

interface Props {
  /** Ämnen som har källor, i menyns ordning. */
  ämnen: string[]
  iDag: ReturnType<typeof useAmnenIDag>
  platser: string[]
  inloggad: boolean
  onÖppnaMeny: () => void
}

/** Fliken Ämnen på mobil: ett kort per ämne med antalet i dag och det senaste. */
export default function AmnenMobil({ ämnen, iDag, platser, inloggad, onÖppnaMeny }: Props) {
  return (
    <div className="absolute inset-0 overflow-y-auto bg-[#f8fafc] dark:bg-slate-950 text-slate-900">
      <Flikhuvud titel="Ämnen" undertitel={`${stor(platserText(platser))} · i dag`} />
      {iDag.isError && !iDag.data && (
        <OkantListaMeddelande
          text="Vi kunde inte hämta dagens händelser just nu."
          onForsokIgen={() => void iDag.refetch()}
        />
      )}
      <ul className="grid grid-cols-2 gap-2 px-3 py-3.5">
        {ämnen.map((namn) => {
          const rad = iDag.data?.find((ä) => ä.amne === namn)
          let text: ReactNode = iDag.isPending ? 'Hämtar...' : null
          if (rad)
            text =
              kortText(rad.senaste) ||
              (rad.helaLandet ? `Hela landet: ${rad.helaLandet.title}` : tomtKort(namn, platser))
          return (
            <li key={namn} className="min-w-0">
              <Link
                to={vyAdress({ typ: 'ämne', namn })}
                state={{ frånStartsidan: true }}
                className="block h-full min-h-[84px] px-3 py-2.5 rounded-[14px] border not-dark:bg-white dark:bg-slate-900 not-dark:border-slate-200 dark:border-slate-800"
              >
                <span className="flex justify-between gap-2 text-[13px] font-bold">
                  <span className="min-w-0 break-words">{kortÄmnesnamn(namn)}</span>
                  {rad && (
                    <span className="text-violet-600 dark:text-violet-300">
                      <span aria-hidden="true">{rad.antal}</span>
                      <span className="sr-only">{`, ${rad.antal} i dag. `}</span>
                    </span>
                  )}
                </span>
                <span className="mt-1 text-xs leading-[1.35] text-slate-600 line-clamp-2 break-words hyphens-auto">
                  {text}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
      {/* Sidomenyn har fortfarande det som inte har någon egen vy på mobil än. */}
      <button
        type="button"
        onClick={onÖppnaMeny}
        className="block w-full min-h-11 px-4 pb-4 text-left text-sm font-semibold text-violet-600 dark:text-violet-300"
      >
        {inloggad ? 'Mitt flöde, Sparat och alla källor' : 'Alla källor'} ›
      </button>
    </div>
  )
}
