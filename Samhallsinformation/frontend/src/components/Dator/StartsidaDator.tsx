import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { fetchEvent, fetchEvents } from '../../api/events'
import { fetchSources } from '../../api/sources'
import type { ViktigtNuMeddelande } from '../../api/viktigtNu'
import { useAuth } from '../../context/AuthContext'
import { useFlags } from '../../context/FeatureFlagsContext'
import { useSavedEvents } from '../../context/SavedEventsContext'
import { useAmnenIDag, useAmnenMedKällor, useAmnesHändelser } from '../../hooks/useAmnen'
import { useDagensLäge } from '../../hooks/useDagensLage'
import { useFoljKallor } from '../../hooks/useFoljKallor'
import { useNu } from '../../hooks/useNu'
import { useSok } from '../../hooks/useSok'
import { useMittFlode, useSparatFlode, type ServerFlode } from '../../hooks/useServerFlode'
import { antalPerÄmne } from '../../lib/amnen'
import { grupperaKällor } from '../../lib/amnesMeny'
import { läsVy, platserText, stor, vyAdress, vyNamn } from '../../lib/datorvy'
import { gällerSedanTidigare, läsValdaPlatser } from '../../lib/laget'
import { sparaSökning, sökförslag } from '../../lib/sok'
import { kortTid } from '../../lib/tidslinje'
import { citat, formatUtfärdat, säkerLänk, utanCitattecken } from '../../lib/viktigtNu'
import type { CanonicalEvent, Source } from '../../types'
import { AmnetsLage, LaddaFler, OkantListaMeddelande } from '../NewsFeed/FlodesLage'
import HandelseSida from '../NewsFeed/HandelseSida'
import Platsfilter from '../NewsFeed/Platsfilter'
import { Sökstart } from '../NewsFeed/SokDelar'
import Soktraffar from '../NewsFeed/Soktraffar'
import ViktigtNuSektion from '../ViktigtNu/ViktigtNuSektion'
import { useViktigtNu } from '../ViktigtNu/useViktigtNu'
import AmnenDator from './AmnenDator'
import FlodeLista, { SparadLista } from './FlodeLista'
import Hogerkolumn from './Hogerkolumn'
import RodRuta from './RodRuta'
import Topprad from './Topprad'
import Vanstermeny from './Vanstermeny'

// Startsidan på dator i den nya designen (flaggan ny_design): menyn till
// vänster, listan i mitten och dagen i siffror till höger. När man öppnar något
// byts bara mittkolumnen. Adressen säger vad som visas, se lib/datorvy.

const HÄMTADE = 50

const RÖD_KNAPP =
  'shrink-0 h-10 px-4 flex items-center rounded-[10px] text-sm font-semibold not-dark:bg-[#fff] not-dark:text-red-700 dark:bg-red-900 dark:text-[#fff]'

const nyastFörst = (a: CanonicalEvent, b: CanonicalEvent) =>
  new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()

export default function StartsidaDator() {
  const { isLoggedIn } = useAuth()
  const flaggor = useFlags()
  const navigate = useNavigate()
  const location = useLocation()
  const [params] = useSearchParams()
  const nu = useNu()
  const meddelanden = useViktigtNu()
  const [platser, setPlatser] = useState(läsValdaPlatser)

  const vy = läsVy(params, location.state, isLoggedIn)
  const öppnadId = params.get('handelse')
  const visarPlatsval = !öppnadId && flaggor.flode_platsfilter && params.get('vy') === 'plats'

  const { data: sources = [] } = useQuery<Source[]>({
    queryKey: ['sources'],
    queryFn: fetchSources,
  })
  const källnamn = useMemo(
    () => Object.fromEntries(sources.map((s) => [s.id, s.shortName])),
    [sources],
  )
  const ämneFörKälla = useMemo(
    () => Object.fromEntries(sources.map((s) => [s.id, s.amne ?? undefined])),
    [sources],
  )
  const källgrupper = useMemo(() => grupperaKällor(sources), [sources])

  // Hela flödet hämtas alltid: kritiska larm och siffrorna visas i alla vyer.
  const alla = useQuery({
    queryKey: ['events', 'all'],
    queryFn: () => fetchEvents({ pageSize: HÄMTADE }),
  })
  const källansNamn = vy.typ === 'källa' ? vy.namn : null
  const källans = useQuery({
    queryKey: ['events', källansNamn],
    queryFn: () => fetchEvents({ shortName: källansNamn!, pageSize: HÄMTADE }),
    enabled: källansNamn !== null,
  })
  const mitt = useMittFlode(vy.typ === 'mitt')
  const sparat = useSparatFlode(vy.typ === 'sparat')

  const allaHändelser = useMemo(() => alla.data?.events ?? [], [alla.data])
  const visadPlats = vy.typ === 'plats' ? vy.namn : null
  const visadePlatser = !flaggor.flode_platsfilter ? [] : visadPlats ? [visadPlats] : platser
  const { läge, tidslinje, platsstatus, larmstatus, försökIgen } = useDagensLäge(
    allaHändelser,
    visadePlatser,
    nu,
    { heltDygn: false },
  )
  const platsernas = useMemo(
    () => [...läge.kritiska, ...läge.viktiga, ...tidslinje].sort(nyastFörst),
    [läge, tidslinje],
  )

  const ämnen = useAmnenMedKällor(sources)
  const iDag = useAmnenIDag(visadePlatser, nu)
  const ämnets = useAmnesHändelser(
    vy.typ === 'ämne' ? vy.namn : null,
    visadePlatser,
    läge.kritiska,
    ämneFörKälla,
    nu,
  )

  const valdaPlatser = flaggor.flode_platsfilter ? platser : []
  const sökning = useSok(
    vy.typ === 'sök' ? vy.ord : '',
    vy.typ === 'sök' && vy.helaLandet ? [] : valdaPlatser,
    källgrupper,
    nu,
  )
  function sökPå(ord: string) {
    sparaSökning(ord)
    navigate(vyAdress({ typ: 'sök', ord, helaLandet: false }))
  }

  const hittad = [
    ...platsernas,
    ...allaHändelser,
    ...ämnets.events,
    ...sökning.flöde.events,
    ...(källans.data?.events ?? []),
    ...mitt.events,
    ...sparat.events,
  ].find((e) => e.id === öppnadId)
  const separat = useQuery({
    queryKey: ['event', öppnadId],
    queryFn: () => fetchEvent(öppnadId!),
    enabled: !!öppnadId && !hittad && !alla.isPending,
  })
  const öppnad = hittad ?? separat.data

  const gåTill = (adress: string) => navigate(adress, { state: { frånStartsidan: true } })
  function öppna(id: string) {
    const nya = new URLSearchParams(vyAdress(vy).slice(2))
    nya.set('handelse', id)
    gåTill(`/?${nya}`)
  }
  // Från en push finns ingen lista att backa till.
  const tillbaka = () =>
    (location.state as { frånStartsidan?: boolean } | null)?.frånStartsidan
      ? navigate(-1)
      : navigate(vyAdress(vy))

  const onVäljPlats = flaggor.flode_platsfilter ? () => gåTill('/?vy=plats') : undefined
  const dagen = new Date(nu)
  const harUndersida = !!öppnadId || visarPlatsval
  const visarNuläget = vy.typ === 'alla' || vy.typ === 'mitt' || vy.typ === 'plats'
  const lista = { källnamn, nu, onÖppna: öppna }

  function innehåll(): ReactNode {
    if (vy.typ === 'mitt') return <Mittflöde flöde={mitt} dölj={läge.kritiska} lista={lista} />
    if (vy.typ === 'sparat') return <Sparat flöde={sparat} lista={lista} />
    if (vy.typ === 'sök')
      return vy.ord ? (
        <Soktraffar
          {...lista}
          vy="dator"
          sökt={vy.ord}
          sökning={sökning}
          valdaPlatser={valdaPlatser}
          helaLandet={vy.helaLandet}
        />
      ) : (
        <>
          <Rubrik text="Sök" sida="" />
          <Sökstart
            key={String(isLoggedIn)}
            förslag={sökförslag(källgrupper, ämnen)}
            onSök={sökPå}
          />
        </>
      )
    if (vy.typ === 'ämnen')
      return (
        <>
          <Rubrik text="Ämnen" sida={`${stor(platserText(visadePlatser))} · i dag`} />
          <AmnenDator ämnen={ämnen} iDag={iDag} platser={visadePlatser} nu={nu} />
        </>
      )
    if (vy.typ === 'ämne') {
      const källor = [...källgrupper].filter(([, g]) => g.some((s) => s.amne === vy.namn))
      return (
        <>
          <Link
            to={vyAdress({ typ: 'ämnen' })}
            className="inline-block mb-1.5 text-sm font-semibold text-violet-600 hover:underline"
          >
            ‹ Alla ämnen
          </Link>
          <Rubrik text={vy.namn} sida={stor(platserText(visadePlatser))} />
          {källor.length > 0 && <KällorFörÄmne key={vy.namn} namn={källor.map(([namn]) => namn)} />}
          <AmnetsLage
            ämne={vy.namn}
            platser={visadePlatser}
            flode={ämnets}
            larmstatus={larmstatus}
            onForsokLarmIgen={försökIgen}
          />
          <FlodeLista {...lista} händelser={ämnets.events} />
          {ämnets.harFler && <LaddaFler flode={ämnets} />}
        </>
      )
    }

    const hämtning = vy.typ === 'källa' ? källans : alla
    if (hämtning.isPending) return <Notis>Hämtar händelser...</Notis>
    if (hämtning.isError)
      return (
        <OkantListaMeddelande
          text="Vi kunde inte hämta händelserna just nu."
          onForsokIgen={() => void hämtning.refetch()}
        />
      )

    if (vy.typ === 'källa') {
      const händelser = [...(källans.data?.events ?? [])].sort(nyastFörst)
      return (
        <>
          <Rubrik text={vy.namn} sida={källgrupper.get(vy.namn)?.[0]?.amne ?? ''} />
          {händelser.length === 0 && <Notis>Inga händelser hittades.</Notis>}
          <FlodeLista {...lista} händelser={händelser} />
        </>
      )
    }

    const platsfel =
      platsstatus === 'fel' ? (
        <OkantListaMeddelande
          text={
            visadePlatser.length > 0
              ? `Vi kunde inte hämta händelserna för ${platserText(visadePlatser)} just nu.`
              : 'Vi kunde inte kontrollera om det finns kritiska larm just nu.'
          }
          onForsokIgen={försökIgen}
        />
      ) : (
        platsstatus === 'laddar' &&
        (visadePlatser.length > 0 || platsernas.length === 0) && (
          <Notis>Hämtar händelserna för {platserText(visadePlatser)}...</Notis>
        )
      )

    const kritiska = new Set(läge.kritiska.map((e) => e.id))
    const händelser = platsernas.filter((e) => !kritiska.has(e.id))
    const harIDag = händelser.some(
      (e) =>
        gällerSedanTidigare(e, dagen) ||
        new Date(e.publishedAt).toDateString() === dagen.toDateString(),
    )
    const källor = new Set(platsernas.map((e) => källnamn[e.sourceId]).filter(Boolean)).size
    return (
      <>
        <KritiskaHändelser händelser={läge.kritiska} källnamn={källnamn} nu={nu} onÖppna={öppna} />
        <Rubrik
          text={`I dag i ${platserText(visadePlatser)}`}
          sida={källor > 0 && !platsfel ? `${källor} av ${källgrupper.size} källor` : ''}
        />
        {platsfel || (!harIDag && <Notis>Inget nytt i dag än.</Notis>)}
        <FlodeLista {...lista} händelser={händelser} iDag />
      </>
    )
  }

  return (
    <div className="h-full flex flex-col bg-[#f8fafc] dark:bg-slate-950 text-slate-900">
      <Topprad
        platser={platser}
        onVäljPlats={onVäljPlats}
        sökt={vy.typ === 'sök' ? vy.ord : ''}
        onSök={sökPå}
      />
      <div className="flex-1 min-h-0 flex">
        <Vanstermeny
          vald={harUndersida ? null : vy}
          källgrupper={källgrupper}
          antal={antalPerÄmne(iDag.data)}
          platser={platser}
          onVäljPlats={onVäljPlats}
        />
        <main className="flex-1 min-w-0 flex flex-col">
          <KritiskaMeddelanden meddelanden={meddelanden.kritiska} nu={nu} />
          <div className="relative flex-1 min-h-0">
            {/* invisible i stället för att monteras av: då är man kvar på samma
                ställe i listan när man går tillbaka. */}
            <Kolumn key={vyAdress(vy)} dold={harUndersida}>
              {visarNuläget && (
                <ViktigtNuSektion
                  vy="kolumn"
                  övriga={meddelanden.övriga}
                  onDölj={meddelanden.dölj}
                />
              )}
              {innehåll()}
            </Kolumn>
            {öppnadId && (
              <Undersida key={öppnadId} text={`Tillbaka till ${vyNamn(vy)}`} onTillbaka={tillbaka}>
                {öppnad ? (
                  <HandelseSida
                    vy="dator"
                    event={öppnad}
                    källa={källnamn[öppnad.sourceId] ?? 'källan'}
                    nu={nu}
                    ämne={ämneLänk(ämneFörKälla[öppnad.sourceId])}
                  />
                ) : (
                  <Notis>
                    {separat.isError
                      ? 'Vi kunde inte hämta händelsen just nu.'
                      : separat.data === null
                        ? 'Händelsen finns inte längre.'
                        : 'Hämtar händelsen...'}
                  </Notis>
                )}
              </Undersida>
            )}
            {visarPlatsval && (
              <Undersida text="Tillbaka" onTillbaka={tillbaka}>
                <h1 className="mt-3 mb-4 text-xl font-bold">Välj platser</h1>
                <Platsfilter sources={sources} onÄndrat={setPlatser} />
              </Undersida>
            )}
          </div>
        </main>
        <Hogerkolumn
          händelser={allaHändelser}
          hämtade={HÄMTADE}
          kritiska={[...läge.kritiska, ...meddelanden.kritiska]}
          platser={valdaPlatser}
          visadPlats={visadPlats}
          källgrupper={källgrupper}
          källnamn={källnamn}
          nu={nu}
        />
      </div>
    </div>
  )
}

const ämneLänk = (namn: string | undefined) =>
  namn ? { namn, adress: vyAdress({ typ: 'ämne', namn }) } : undefined

function Kolumn({ dold, children }: { dold: boolean; children: ReactNode }) {
  return (
    <div className={`h-full overflow-y-auto ${dold ? 'invisible' : ''}`}>
      <div className="max-w-[960px] mx-auto px-7 py-5">{children}</div>
    </div>
  )
}

/** Ersätter listan i mittkolumnen tills man går tillbaka. */
function Undersida({
  text,
  onTillbaka,
  children,
}: {
  text: string
  onTillbaka: () => void
  children: ReactNode
}) {
  const knapp = useRef<HTMLButtonElement>(null)
  // Listan under döljs, så fokus måste flyttas hit.
  useEffect(() => knapp.current?.focus({ preventScroll: true }), [])
  return (
    <div className="absolute inset-0 overflow-y-auto">
      <div className="max-w-[960px] mx-auto px-7 py-5">
        <button
          ref={knapp}
          type="button"
          onClick={onTillbaka}
          className="text-sm font-semibold text-violet-600 hover:underline"
        >
          ‹ {text}
        </button>
        {children}
      </div>
    </div>
  )
}

function Rubrik({ text, sida }: { text: string; sida: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 mb-2.5">
      <h1 className="min-w-0 text-xl font-bold break-words">{text}</h1>
      <p className="shrink-0 text-[13px] text-slate-500">{sida}</p>
    </div>
  )
}

// Så många källor får plats på ungefär två rader.
const VISADE_KÄLLOR = 8

/** Källorna i ett ämne, som länkar. Kommun och region kan ha hundratals. */
function KällorFörÄmne({ namn }: { namn: string[] }) {
  const [visaAlla, setVisaAlla] = useState(false)
  const visade = visaAlla ? namn : namn.slice(0, VISADE_KÄLLOR)
  return (
    <p className="text-[13px] text-slate-500">
      Källor:{' '}
      {visade.map((n, i) => (
        <span key={n}>
          {i > 0 && ', '}
          <Link
            to={vyAdress({ typ: 'källa', namn: n })}
            className="font-semibold text-violet-600 hover:underline"
          >
            {n}
          </Link>
        </span>
      ))}
      {namn.length > VISADE_KÄLLOR && (
        <>
          {' '}
          <button
            type="button"
            onClick={() => setVisaAlla((v) => !v)}
            aria-expanded={visaAlla}
            className="font-semibold text-slate-700 underline"
          >
            {visaAlla ? 'Visa färre' : `och ${namn.length - VISADE_KÄLLOR} till`}
          </button>
        </>
      )}
    </p>
  )
}

function Notis({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="py-4 text-sm text-slate-600">
      {children}
    </p>
  )
}

/**
 * Kritiska meddelanden (t.ex. VMA). De ligger utanför det som rullar och syns
 * även när en händelse är öppen: de får inte gå att missa medan de gäller.
 */
function KritiskaMeddelanden({
  meddelanden,
  nu,
}: {
  meddelanden: ViktigtNuMeddelande[]
  nu: number
}) {
  if (meddelanden.length === 0) return null
  return (
    <div className="shrink-0 max-h-[50%] overflow-y-auto">
      <div className="max-w-[960px] mx-auto px-7 pt-5 flex flex-col gap-3">
        {meddelanden.map((m) => {
          const länk = säkerLänk(m.lank)
          return (
            <div key={m.id} role="alert">
              <RodRuta
                rad={`Kritisk · Just nu · ${m.kalla} ${formatUtfärdat(m.visasFranUtc, nu)}${m.omrade !== 'Hela landet' ? ` · ${m.omrade}` : ''}`}
                rubrik={m.rubrik}
                text={utanCitattecken(m.text) ? citat(m.text) : undefined}
                åtgärd={
                  länk && (
                    <a
                      href={länk}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Läs mer hos ${m.kalla}`}
                      className={RÖD_KNAPP}
                    >
                      Läs mer ↗
                    </a>
                  )
                }
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}

function KritiskaHändelser({
  händelser,
  källnamn,
  nu,
  onÖppna,
}: {
  händelser: CanonicalEvent[]
  källnamn: Record<number, string>
  nu: number
  onÖppna: (id: string) => void
}) {
  if (händelser.length === 0) return null
  return (
    <div className="flex flex-col gap-3 mb-5">
      {händelser.map((e) => (
        <RodRuta
          key={e.id}
          rad={`Kritisk · ${källnamn[e.sourceId] ?? 'Okänd källa'} ${kortTid(e.publishedAt, new Date(nu))}`}
          rubrik={e.title}
          text={citat(e.content)}
          korta
          åtgärd={
            <button
              type="button"
              onClick={() => onÖppna(e.id)}
              aria-label={`Läs mer om ${e.title}`}
              className={RÖD_KNAPP}
            >
              Läs mer
            </button>
          }
        />
      ))}
    </div>
  )
}

interface Lista {
  källnamn: Record<number, string>
  nu: number
  onÖppna: (id: string) => void
}

function Mittflöde({
  flöde,
  dölj,
  lista,
}: {
  flöde: ServerFlode
  dölj: CanonicalEvent[]
  lista: Lista
}) {
  const { foljda } = useFoljKallor()
  const antal = new Set([...foljda].map((id) => lista.källnamn[id]).filter(Boolean)).size
  const kritiska = new Set(dölj.map((e) => e.id))
  return (
    <>
      <KritiskaHändelser
        händelser={dölj}
        källnamn={lista.källnamn}
        nu={lista.nu}
        onÖppna={lista.onÖppna}
      />
      <Rubrik
        text="Mitt flöde"
        sida={antal > 0 ? `${antal} ${antal === 1 ? 'källa' : 'källor'}` : ''}
      />
      {flöde.lage === 'laddar' && <Notis>Hämtar ditt flöde...</Notis>}
      {flöde.lage === 'fel' && (
        <OkantListaMeddelande
          text="Vi kunde inte hämta ditt flöde just nu."
          onForsokIgen={flöde.forsokIgen}
        />
      )}
      {flöde.lage === 'klar' && flöde.events.length === 0 && (
        <Notis>
          Inget från källorna du följer just nu. Se{' '}
          <Link to="/" className="font-semibold text-violet-600 hover:underline">
            Alla händelser
          </Link>{' '}
          eller lägg till fler i{' '}
          <Link
            to="/profil?section=mina-kallor"
            className="font-semibold text-violet-600 hover:underline"
          >
            Mina källor
          </Link>
          .
        </Notis>
      )}
      <FlodeLista {...lista} händelser={flöde.events.filter((e) => !kritiska.has(e.id))} />
      {flöde.harFler && <LaddaFler flode={flöde} />}
    </>
  )
}

function Sparat({ flöde, lista }: { flöde: ServerFlode; lista: Lista }) {
  const { sparade, lage, toggleSparad } = useSavedEvents()
  // En händelse som just tagits bort försvinner direkt, utan omhämtning.
  const händelser = lage === 'klar' ? flöde.events.filter((e) => sparade.has(e.id)) : flöde.events
  const antal = `${händelser.length} ${händelser.length === 1 ? 'händelse' : 'händelser'} · `
  return (
    <>
      <Rubrik
        text="Sparat"
        sida={`${flöde.lage === 'klar' && !flöde.harFler ? antal : ''}bara du ser dem`}
      />
      {flöde.lage === 'laddar' && <Notis>Hämtar dina sparade händelser...</Notis>}
      {flöde.lage === 'fel' && (
        <OkantListaMeddelande
          text="Vi kunde inte hämta dina sparade händelser just nu."
          onForsokIgen={flöde.forsokIgen}
        />
      )}
      {flöde.lage === 'klar' && händelser.length === 0 && (
        <Notis>Inget sparat än. Öppna en händelse och välj Spara.</Notis>
      )}
      {händelser.length > 0 && (
        <SparadLista {...lista} händelser={händelser} onTaBort={(id) => toggleSparad(id)} />
      )}
      {flöde.harFler && <LaddaFler flode={flöde} />}
    </>
  )
}
