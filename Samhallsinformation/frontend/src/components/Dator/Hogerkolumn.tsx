import { useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { fetchPlatsHandelser } from '../../api/platser'
import { useAuth } from '../../context/AuthContext'
import { useFoljKallor } from '../../hooks/useFoljKallor'
import { dagsantal, täckerHelaDagen, vyAdress, type Dagsantal } from '../../lib/datorvy'
import type { CanonicalEvent, Source } from '../../types'
import Kontoruta from './Kontoruta'
import { KORT } from './stil'

interface Props {
  /** Hela flödets senaste händelser. */
  händelser: CanonicalEvent[]
  /** Så många händelser flödet hämtar som mest. */
  hämtade: number
  /** Kritiska händelser och meddelanden, alltså de röda rutorna. */
  kritiska: { id: string }[]
  platser: string[]
  /** Platsen som visas i mittkolumnen, när en enda är vald där. */
  visadPlats: string | null
  källgrupper: Map<string, Source[]>
  källnamn: Record<number, string>
  nu: number
}

// Fler källor än så göms bakom en knapp, så att resten av kolumnen syns.
const VISADE_KÄLLOR = 6

/** Till höger på dator: dagens antal, platsens källor och rutan om konto. */
export default function Hogerkolumn(props: Props) {
  const { isLoggedIn } = useAuth()
  const { händelser, hämtade, kritiska, platser, nu } = props
  return (
    <aside
      aria-label="Dagen i siffror"
      className="max-lg:hidden w-[300px] shrink-0 overflow-y-auto py-5 pr-6"
    >
      {platser.length > 0 ? (
        // Nyckeln: ett klick på en plats i menyn byter plats även här.
        <Platskort key={props.visadPlats} {...props} />
      ) : (
        <Antalkort
          rubrik={
            <h2 className="text-sm font-bold">
              {täckerHelaDagen(händelser, hämtade, new Date(nu))
                ? 'Hela landet i dag'
                : `De ${händelser.length} senaste i hela landet`}
            </h2>
          }
          antal={dagsantal(händelser, kritiska, new Date(nu))}
        />
      )}
      {!isLoggedIn && (
        <>
          <Kontoruta />
          <p className="mt-3 mx-1 text-xs leading-[1.45] text-slate-500">
            Samhällsinformation är ingen myndighet. Vi samlar det som myndigheter, kommuner och
            regioner publicerar och länkar till källan.
          </p>
        </>
      )}
    </aside>
  )
}

function Siffra({ värde, namn, färg }: { värde: number; namn: string; färg?: string }) {
  return (
    // dt måste stå före dd; siffran visas ändå överst.
    <div className="flex flex-col-reverse justify-end">
      <dt className="text-xs text-slate-500">{namn}</dt>
      <dd className={`text-2xl font-bold ${värde > 0 && färg ? färg : ''}`}>{värde}</dd>
    </div>
  )
}

function Antalkort({ rubrik, antal }: { rubrik: ReactNode; antal: Dagsantal | null }) {
  return (
    <section className={`${KORT} p-4`}>
      {rubrik}
      {antal && (
        <dl className="grid grid-cols-3 gap-2 mt-3 text-center">
          <Siffra värde={antal.kritisk} namn="Kritisk" färg="text-red-600" />
          <Siffra värde={antal.viktigt} namn="Viktigt" färg="text-amber-700" />
          <Siffra värde={antal.övrigt} namn="Övrigt" />
        </dl>
      )}
    </section>
  )
}

function Platskort({ kritiska, platser, visadPlats, källgrupper, källnamn, nu }: Props) {
  const [vald, setVald] = useState(visadPlats)
  const [visaAlla, setVisaAlla] = useState(false)
  const plats = vald && platser.includes(vald) ? vald : platser[0]
  // Samma nyckel som Platsfilter och useDagensLäge, så att svaret delas.
  const { data, isError } = useQuery({
    queryKey: ['platser-handelser', [...platser].sort().join(',')],
    queryFn: () => fetchPlatsHandelser(platser),
  })
  const händelser = data?.find((s) => s.plats === plats)?.handelser

  // Källorna som haft något om platsen det senaste dygnet, flest först.
  const antalPerKälla = new Map<string, number>()
  for (const e of händelser ?? []) {
    const namn = källnamn[e.sourceId]
    if (namn) antalPerKälla.set(namn, (antalPerKälla.get(namn) ?? 0) + 1)
  }
  const källor = [...antalPerKälla].sort((a, b) => b[1] - a[1]).map(([namn]) => namn)

  return (
    <>
      <Antalkort
        rubrik={
          platser.length > 1 ? (
            <h2 className="text-sm font-bold">
              <select
                value={plats}
                onChange={(e) => setVald(e.target.value)}
                aria-label="Plats att visa"
                className="max-w-full -ml-1 bg-transparent font-bold cursor-pointer dark:[&>option]:bg-slate-900"
              >
                {platser.map((p) => (
                  <option key={p} value={p}>
                    {p} i dag
                  </option>
                ))}
              </select>
            </h2>
          ) : (
            <h2 className="text-sm font-bold">{plats} i dag</h2>
          )
        }
        antal={händelser ? dagsantal(händelser, kritiska, new Date(nu)) : null}
      />
      {!data && (
        <p role="status" className="mt-2 mx-1 text-xs text-slate-500">
          {isError ? 'Vi kunde inte hämta platsens händelser just nu.' : 'Hämtar...'}
        </p>
      )}
      {källor.length > 0 && (
        <section className={`${KORT} p-4 mt-3`}>
          <h2 className="text-sm font-bold">Källor för {plats}</h2>
          <ul>
            {(visaAlla ? källor : källor.slice(0, VISADE_KÄLLOR)).map((namn) => (
              <Källrad key={namn} namn={namn} grupp={källgrupper.get(namn) ?? []} />
            ))}
          </ul>
          {källor.length > VISADE_KÄLLOR && (
            <button
              type="button"
              onClick={() => setVisaAlla((v) => !v)}
              aria-expanded={visaAlla}
              className="mt-3 text-[13px] font-semibold text-violet-600 hover:underline"
            >
              {visaAlla ? 'Visa färre' : `Visa alla ${källor.length} källor`}
            </button>
          )}
        </section>
      )}
    </>
  )
}

/** En källa: inloggade kan följa den, besökare ser ämnet. */
function Källrad({ namn, grupp }: { namn: string; grupp: Source[] }) {
  const { isLoggedIn } = useAuth()
  const { foljer, sattFoljer, redo, sparar } = useFoljKallor()
  const ids = grupp.map((s) => s.id)
  const följer = foljer(ids)
  return (
    <li
      className={`mt-3 flex items-baseline justify-between gap-x-2 ${isLoggedIn ? '' : 'flex-wrap'}`}
    >
      <Link
        to={vyAdress({ typ: 'källa', namn })}
        className="min-w-0 text-[13px] break-words hyphens-auto hover:underline"
      >
        {namn}
      </Link>
      {isLoggedIn ? (
        <button
          type="button"
          onClick={() => sattFoljer(ids, !följer)}
          disabled={!redo || sparar || ids.length === 0}
          aria-pressed={följer}
          aria-label={`Följ ${namn}`}
          className="shrink-0 text-xs font-semibold text-violet-600 hover:underline disabled:opacity-50"
        >
          {följer ? 'Följer' : 'Följ'}
        </button>
      ) : (
        <span className="shrink-0 text-xs text-slate-500">{grupp[0]?.amne}</span>
      )}
    </li>
  )
}
