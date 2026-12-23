import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { useFlags } from '../../context/FeatureFlagsContext'
import { useDagensLäge } from '../../hooks/useDagensLage'
import { useNu } from '../../hooks/useNu'
import { läsValdaPlatser, platsetikett } from '../../lib/laget'
import type { CanonicalEvent, Source } from '../../types'
import ViktigtNuSektion from '../ViktigtNu/ViktigtNuSektion'
import { useViktigtNu } from '../ViktigtNu/useViktigtNu'
import HandelseSida from './HandelseSida'
import LagetOverdel from './LagetOverdel'
import Platsfilter from './Platsfilter'
import Tidslinje from './Tidslinje'
import Undersida from './Undersida'

// Startsidan på mobil i den nya designen (flaggan ny_design): läget i dag överst
// och resten som en tidslinje. En händelse och platsvalet öppnas ovanpå. Vad som
// är öppet står i adressen, så att telefonens tillbakaknapp och push-länkar
// fungerar: /?handelse=<id> och /?vy=plats.

interface Props {
  /** Hela flödets händelser, nyast först. */
  händelser: CanonicalEvent[]
  sources: Source[]
  källnamn: Record<number, string>
  öppnadId: string | null
  /** Hämtas separat när händelsen inte finns i flödet, t.ex. från en äldre notis. */
  öppnadSeparat: { event?: CanonicalEvent | null; fel: boolean }
}

export default function StartsidaMobil({
  händelser,
  sources,
  källnamn,
  öppnadId,
  öppnadSeparat,
}: Props) {
  const flaggor = useFlags()
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const nu = useNu()
  const { övriga: viktigtNu, dölj: döljViktigtNu } = useViktigtNu()

  // Läses vid varje rendering: valet ändras i platsvyn och gäller när man går tillbaka.
  const platser = flaggor.flode_platsfilter ? läsValdaPlatser() : []
  const { läge, tidslinje, platsstatus, försökIgen } = useDagensLäge(händelser, platser, nu, {
    heltDygn: true,
  })
  const harKort = läge.kritiska.length + läge.viktiga.length > 0

  const visarPlatser = !öppnadId && flaggor.flode_platsfilter && searchParams.get('vy') === 'plats'
  const harUndersida = !!öppnadId || visarPlatser

  const gåTill = (adress: string) => navigate(adress, { state: { frånStartsidan: true } })
  // Från en push finns ingen startsida att backa till.
  const tillbaka = () =>
    (location.state as { frånStartsidan?: boolean } | null)?.frånStartsidan
      ? navigate(-1)
      : navigate('/')

  const öppnad = öppnadId
    ? ([...läge.kritiska, ...läge.viktiga, ...tidslinje, ...händelser].find(
        (e) => e.id === öppnadId,
      ) ?? öppnadSeparat.event)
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

      {öppnadId && (
        <Undersida
          key={öppnadId}
          titel={
            sources.find((s) => s.id === öppnad?.sourceId)?.amne ??
            (öppnad && källnamn[öppnad.sourceId]) ??
            'Händelse'
          }
          undertitel={platsetikett(platser)}
          onTillbaka={tillbaka}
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
        <Undersida titel="Välj platser" onTillbaka={tillbaka}>
          <div className="p-4">
            <Platsfilter sources={sources} />
          </div>
        </Undersida>
      )}
    </div>
  )
}
