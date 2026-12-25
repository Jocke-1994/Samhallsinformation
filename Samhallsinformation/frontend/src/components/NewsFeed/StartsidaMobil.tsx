import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { useMemo } from 'react'
import { useAuth } from '../../context/AuthContext'
import { useFlags } from '../../context/FeatureFlagsContext'
import { useAmnenIDag, useAmnenMedKällor, useAmnesHändelser } from '../../hooks/useAmnen'
import { useDagensLäge } from '../../hooks/useDagensLage'
import { useNu } from '../../hooks/useNu'
import { useSok } from '../../hooks/useSok'
import { kortÄmnesnamn } from '../../lib/amnen'
import { grupperaKällor } from '../../lib/amnesMeny'
import { läsVy, platserText, stor, vyAdress } from '../../lib/datorvy'
import { läsValdaPlatser, platsetikett } from '../../lib/laget'
import { sparaSökning, sökförslag } from '../../lib/sok'
import type { CanonicalEvent, Source } from '../../types'
import ViktigtNuSektion from '../ViktigtNu/ViktigtNuSektion'
import { useViktigtNu } from '../ViktigtNu/useViktigtNu'
import AmnenMobil from './AmnenMobil'
import Flikhuvud from './Flikhuvud'
import { AmnetsLage, LaddaFler } from './FlodesLage'
import HandelseSida from './HandelseSida'
import LagetOverdel from './LagetOverdel'
import Platsfilter from './Platsfilter'
import { Sökstart } from './SokDelar'
import Sokfalt from './Sokfalt'
import Soktraffar from './Soktraffar'
import Tidslinje from './Tidslinje'
import Undersida from './Undersida'

// Startsidan på mobil i den nya designen (flaggan ny_design): läget i dag överst
// och resten som en tidslinje. Flikarna Ämnen och Sök, ett ämne, en händelse och platsvalet
// öppnas ovanpå. Vad som är öppet står i adressen, så att telefonens tillbakaknapp
// och push-länkar fungerar: /?vy=amnen, /?amne=<namn>, /?vy=sok, /?sok=<ord>,
// /?handelse=<id> och /?vy=plats.

interface Props {
  /** Hela flödets händelser, nyast först. */
  händelser: CanonicalEvent[]
  sources: Source[]
  källnamn: Record<number, string>
  öppnadId: string | null
  /** Hämtas separat när händelsen inte finns i flödet, t.ex. från en äldre notis. */
  öppnadSeparat: { event?: CanonicalEvent | null; fel: boolean }
  onÖppnaMeny: () => void
}

export default function StartsidaMobil({
  händelser,
  sources,
  källnamn,
  öppnadId,
  öppnadSeparat,
  onÖppnaMeny,
}: Props) {
  const { isLoggedIn } = useAuth()
  const flaggor = useFlags()
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const nu = useNu()
  const { övriga: viktigtNu, dölj: döljViktigtNu } = useViktigtNu()

  // Läses vid varje rendering: valet ändras i platsvyn och gäller när man går tillbaka.
  const platser = flaggor.flode_platsfilter ? läsValdaPlatser() : []
  const { läge, tidslinje, platsstatus, larmstatus, försökIgen } = useDagensLäge(
    händelser,
    platser,
    nu,
    {
      heltDygn: true,
    },
  )
  const harKort = läge.kritiska.length + läge.viktiga.length > 0

  const visarPlatser = !öppnadId && flaggor.flode_platsfilter && searchParams.get('vy') === 'plats'
  const valtÄmne = searchParams.get('amne')
  const visarÄmnen = !öppnadId && !valtÄmne && searchParams.get('vy') === 'amnen'
  const vy = läsVy(searchParams, null, isLoggedIn)
  const sök = vy.typ === 'sök' ? vy : null
  const harUndersida = !!öppnadId || visarPlatser || !!valtÄmne || visarÄmnen || !!sök

  const ämneFörKälla = useMemo(
    () => Object.fromEntries(sources.map((s) => [s.id, s.amne ?? undefined])),
    [sources],
  )
  const ämnen = useAmnenMedKällor(sources)
  const iDag = useAmnenIDag(platser, nu, visarÄmnen)
  const ämnets = useAmnesHändelser(valtÄmne, platser, läge.kritiska, ämneFörKälla, nu)

  const källgrupper = useMemo(() => grupperaKällor(sources), [sources])
  const sökplatser = sök?.helaLandet ? [] : platser
  const sökning = useSok(sök?.ord ?? '', sökplatser, källgrupper, nu)
  function sökPå(ord: string) {
    sparaSökning(ord)
    navigate(vyAdress({ typ: 'sök', ord, helaLandet: false }))
  }

  const gåTill = (adress: string) => navigate(adress, { state: { frånStartsidan: true } })
  // Från en push eller en delad länk finns ingen sida att backa till.
  const tillbakaTill = (adress: string) => () =>
    (location.state as { frånStartsidan?: boolean } | null)?.frånStartsidan
      ? navigate(-1)
      : navigate(adress)
  // Listan som en händelse öppnas från, om det inte är startsidan.
  const listadress = sök?.ord || valtÄmne ? vyAdress(vy) : null

  const öppnad = öppnadId
    ? ([
        ...läge.kritiska,
        ...läge.viktiga,
        ...tidslinje,
        ...händelser,
        ...ämnets.events,
        ...sökning.flöde.events,
      ].find((e) => e.id === öppnadId) ?? öppnadSeparat.event)
    : undefined

  return (
    <div className="relative h-full bg-[#f8fafc] dark:bg-slate-950">
      {/* invisible i stället för att monteras av: då är man kvar på samma ställe
          i tidslinjen när man går tillbaka. */}
      <div className={`h-full overflow-y-auto ${harUndersida ? 'invisible' : ''}`}>
        <LagetOverdel
          läge={läge}
          nu={nu}
          källnamn={källnamn}
          platser={platser}
          platsstatus={platsstatus}
          visaPlatsknapp={flaggor.flode_platsfilter}
          onVäljPlats={() => gåTill('/?vy=plats')}
          onÖppna={(id) => gåTill(`/?handelse=${encodeURIComponent(id)}`)}
          onFörsökIgen={försökIgen}
        />
        {viktigtNu.length > 0 && (
          <ViktigtNuSektion vy="mobil" övriga={viktigtNu} onDölj={döljViktigtNu} />
        )}
        {tidslinje.length > 0 ? (
          <Tidslinje
            händelser={tidslinje}
            källnamn={källnamn}
            nu={nu}
            harKort={harKort}
            onÖppna={(id) => gåTill(`/?handelse=${encodeURIComponent(id)}`)}
          />
        ) : (
          platsstatus === 'klar' &&
          !harKort && <p className="px-4 py-6 text-sm text-slate-600">Inga händelser hittades.</p>
        )}
      </div>

      {visarÄmnen && (
        <AmnenMobil
          ämnen={ämnen}
          iDag={iDag}
          platser={platser}
          inloggad={isLoggedIn}
          onÖppnaMeny={onÖppnaMeny}
        />
      )}
      {valtÄmne && (
        <div key={valtÄmne} className={öppnadId ? 'invisible' : ''}>
          <Undersida
            titel={kortÄmnesnamn(valtÄmne)}
            undertitel={stor(platserText(platser))}
            onTillbaka={tillbakaTill('/?vy=amnen')}
          >
            <div className="px-4">
              <AmnetsLage
                ämne={valtÄmne}
                platser={platser}
                flode={ämnets}
                larmstatus={larmstatus}
                onForsokLarmIgen={försökIgen}
              />
            </div>
            <Tidslinje
              händelser={ämnets.events}
              källnamn={källnamn}
              nu={nu}
              onÖppna={(id) => gåTill(`${listadress}&handelse=${encodeURIComponent(id)}`)}
            />
            {ämnets.harFler && <LaddaFler flode={ämnets} />}
          </Undersida>
        </div>
      )}
      {sök && (
        <div
          key={vyAdress(sök)}
          className={`absolute inset-0 overflow-y-auto bg-[#f8fafc] dark:bg-slate-950 text-slate-900 ${
            öppnadId ? 'invisible' : ''
          }`}
        >
          <Flikhuvud titel="Sök" undertitel={stor(platserText(sökplatser))} />
          <div className="px-4 pt-3">
            <Sokfalt vy="mobil" sökt={sök.ord} onSök={sökPå} />
            {!sök.ord && (
              <Sökstart
                key={String(isLoggedIn)}
                förslag={sökförslag(källgrupper, ämnen)}
                onSök={sökPå}
              />
            )}
          </div>
          {sök.ord && (
            <Soktraffar
              vy="mobil"
              sökt={sök.ord}
              sökning={sökning}
              valdaPlatser={platser}
              helaLandet={sök.helaLandet}
              källnamn={källnamn}
              nu={nu}
              onÖppna={(id) => gåTill(`${listadress}&handelse=${encodeURIComponent(id)}`)}
            />
          )}
        </div>
      )}
      {öppnadId && (
        <Undersida
          key={öppnadId}
          titel={
            sources.find((s) => s.id === öppnad?.sourceId)?.amne ??
            (öppnad && källnamn[öppnad.sourceId]) ??
            'Händelse'
          }
          undertitel={platsetikett(platser)}
          onTillbaka={tillbakaTill(listadress ?? '/')}
        >
          {öppnad ? (
            <HandelseSida event={öppnad} källa={källnamn[öppnad.sourceId] ?? 'källan'} nu={nu} />
          ) : (
            <p role="status" className="p-4 text-sm text-slate-600">
              {öppnadSeparat.fel
                ? 'Vi kunde inte hämta händelsen just nu.'
                : öppnadSeparat.event === null
                  ? 'Händelsen finns inte längre.'
                  : 'Hämtar händelsen...'}
            </p>
          )}
        </Undersida>
      )}
      {visarPlatser && (
        <Undersida titel="Välj platser" onTillbaka={tillbakaTill('/')}>
          <div className="p-4">
            <Platsfilter sources={sources} />
          </div>
        </Undersida>
      )}
    </div>
  )
}
