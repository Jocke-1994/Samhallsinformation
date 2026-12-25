import { useState } from 'react'
import { Link } from 'react-router'
import type { Sökning } from '../../hooks/useSok'
import { platserText, vyAdress } from '../../lib/datorvy'
import { SOK_DAGAR, sökförbehåll, träffrad, träfftid } from '../../lib/sok'
import { platsnamn } from '../../lib/tidslinje'
import type { CanonicalEvent } from '../../types'
import { Rad } from '../Dator/FlodeLista'
import { KORT } from '../Dator/stil'
import { LaddaFler, OkantListaMeddelande } from './FlodesLage'
import { Källträffar, Markerad, Sökfilterknappar, type Sökfilter } from './SokDelar'
import { Tidslinjerad } from './Tidslinje'

interface Props {
  vy: 'mobil' | 'dator'
  sökt: string
  sökning: Sökning
  /** Besökarens valda platser, även när sökningen gäller hela landet. */
  valdaPlatser: string[]
  helaLandet: boolean
  källnamn: Record<number, string>
  nu: number
  onÖppna: (id: string) => void
}

const träffar = (antal: number) =>
  antal === 1 ? '1 träff' : `${antal.toLocaleString('sv-SE')} träffar`

/** Träffarna på en sökning, eller varför det inte finns några. */
export default function Soktraffar(props: Props) {
  const { vy, sökt, sökning, valdaPlatser, helaLandet } = props
  const { flöde, källor } = sökning
  const [filter, setFilter] = useState<Sökfilter>('alla')

  const klar = flöde.lage === 'klar'
  const antal = flöde.total ?? 0
  const totalt = antal + källor.length
  const platser = helaLandet ? [] : valdaPlatser
  const område = platserText(platser)
  const förbehåll = sökförbehåll(platser)
  const visarHändelser = filter !== 'källor'
  const visarKällor = filter !== 'händelser' && källor.length > 0

  const bytOmråde = valdaPlatser.length > 0 && (
    <Link
      to={vyAdress({ typ: 'sök', ord: sökt, helaLandet: !helaLandet })}
      className="font-semibold text-violet-600 dark:text-violet-300 hover:underline"
    >
      Sök i {helaLandet ? platserText(valdaPlatser) : 'hela landet'}
    </Link>
  )

  const källdel = visarKällor && (
    <section className={vy === 'mobil' ? 'px-4 pb-4' : 'mb-3'}>
      <h2
        className={vy === 'mobil' ? 'pt-4 pb-1.5 text-xs font-semibold text-slate-600' : 'sr-only'}
      >
        Källor
      </h2>
      <Källträffar vy={vy} källor={källor} sökt={sökt} />
    </section>
  )

  return (
    <>
      <p role="status" className="sr-only">
        {klar ? `${träffar(totalt)} på ”${sökt}”` : flöde.lage === 'laddar' ? 'Söker' : ''}
      </p>
      {vy === 'dator' && (
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 mb-3">
          <h1 className="min-w-0 text-xl font-bold break-words">
            {klar && totalt > 0 ? `${träffar(totalt)} på ”${sökt}”` : `Sök på ”${sökt}”`}
          </h1>
          <p className="text-[13px] text-slate-500">
            {område.charAt(0).toUpperCase() + område.slice(1)} · senaste {SOK_DAGAR} dagarna
            {bytOmråde && <> · {bytOmråde}</>}
          </p>
        </div>
      )}

      {klar && totalt > 0 && (
        <div className={vy === 'mobil' ? 'px-4 pt-2.5 pb-1' : 'mb-3'}>
          <Sökfilterknappar
            valt={filter}
            onVälj={setFilter}
            händelser={antal}
            källor={källor.length}
          />
        </div>
      )}
      {vy === 'mobil' && klar && antal > 0 && visarHändelser && (
        <p className="px-4 pt-1.5 text-xs text-slate-600">
          Nyast först · senaste {SOK_DAGAR} dagarna
          {bytOmråde && <> · {bytOmråde}</>}
        </p>
      )}

      {vy === 'dator' && källdel}

      {flöde.lage === 'laddar' && (
        <p aria-hidden="true" className="px-4 py-6 text-center text-sm text-slate-600">
          Söker...
        </p>
      )}
      {flöde.lage === 'fel' && (
        <OkantListaMeddelande
          text="Vi kunde inte söka bland händelserna just nu."
          onForsokIgen={flöde.forsokIgen}
        />
      )}
      {klar && antal === 0 && visarHändelser && (
        <IngaTräffar
          rubrik={`Inga ${källor.length > 0 ? 'händelser' : 'träffar'} på ”${sökt}”`}
          text={`Vi har sökt i ${område} de senaste ${SOK_DAGAR} dagarna.`}
          förbehåll={förbehåll}
          helaLandet={platser.length > 0 ? sökt : null}
        />
      )}
      {klar && antal > 0 && visarHändelser && (
        <>
          <Händelser {...props} />
          {flöde.harFler && <LaddaFler flode={flöde} />}
          {förbehåll && (
            <p className={`text-[13px] text-slate-600 ${vy === 'mobil' ? 'px-4 pt-2' : 'mt-3'}`}>
              {förbehåll}
            </p>
          )}
        </>
      )}
      {klar && filter === 'källor' && källor.length === 0 && (
        <p className="px-4 py-6 text-center text-sm text-slate-600">
          Ingen källa matchar ”{sökt}”.
        </p>
      )}

      {vy === 'mobil' && källdel}
    </>
  )
}

function Händelser({ vy, sökt, sökning, källnamn, nu, onÖppna }: Props) {
  const Träffrad = vy === 'mobil' ? Tidslinjerad : Rad
  const enRad = (e: CanonicalEvent) => {
    const under = träffrad(e, sökt)
    return (
      <Träffrad
        key={e.id}
        tid={träfftid(e.publishedAt, new Date(nu))}
        källa={källnamn[e.sourceId] ?? 'Okänd källa'}
        plats={platsnamn(e)}
        text={<Markerad text={e.title} sökt={sökt} />}
        ingress={under && <Markerad text={under} sökt={sökt} />}
        allvar={e.severity}
        onClick={() => onÖppna(e.id)}
      />
    )
  }
  return (
    <ul className={vy === 'mobil' ? 'px-4' : `${KORT} overflow-hidden`}>
      {sökning.flöde.events.map(enRad)}
    </ul>
  )
}

function IngaTräffar({
  rubrik,
  text,
  förbehåll,
  helaLandet,
}: {
  rubrik: string
  text: string
  förbehåll: string | null
  /** Sökordet, när det går att söka i ett större område. */
  helaLandet: string | null
}) {
  return (
    <div className="px-4 pt-7 max-w-md mx-auto">
      <h2 className="text-[17px] font-bold text-center break-words">{rubrik}</h2>
      <p className="mt-1.5 text-sm leading-normal text-center text-slate-600">
        {text} {förbehåll}
      </p>
      {helaLandet && (
        <Link
          to={vyAdress({ typ: 'sök', ord: helaLandet, helaLandet: true })}
          className="mt-5 h-12 flex items-center justify-center rounded-xl bg-violet-600 text-white text-[15px] font-semibold"
        >
          Sök i hela landet
        </Link>
      )}
      <p className="pt-[18px] pb-4 text-[13px] leading-normal text-slate-600">
        Tips: sök på ett enklare ord, en plats eller en källa, till exempel ”SMHI”.
      </p>
    </div>
  )
}
