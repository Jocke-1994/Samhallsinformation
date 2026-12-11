import { useEffect, useId, useMemo, useRef, useState, type RefObject } from 'react'
import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { useSwipeable } from 'react-swipeable'
import Sidebar from '../components/Sidebar/Sidebar'
import MobilTopBar from '../components/common/MobilTopBar'
import NotFoundPage from './NotFoundPage'
import { fetchAmnen, fetchSources } from '../api/sources'
import { useAuth } from '../context/AuthContext'
import { useFlaggLäge, useFlags } from '../context/FeatureFlagsContext'
import { useFoljKallor } from '../hooks/useFoljKallor'
import { useSattFlode } from '../hooks/useSattFlode'
import FlodesVal from '../components/common/FlodesVal'
import { flodesNamn, sorteraFloden } from '../lib/floden'
import { grupperaPerAmne, matcharSok } from '../lib/amnesMeny'
import type { Source } from '../types'

// Skiva 4 (flaggan alla_kallor): alla källor sorterade efter ämne. Inloggade
// följer källor till Mitt flöde; en besökare som trycker Följ får veta att det
// kräver ett konto (beslut 2026-12-05). Källor med samma kortnamn visas som en.

export default function AllaKallorPage() {
  const flaggor = useFlags()
  const { laddat } = useFlaggLäge()
  // Vänta på flaggorna: annars blinkar "sidan finns inte" förbi för den som
  // öppnar en delad länk i en ny flik, innan flaggan hunnit hämtas.
  if (!flaggor.alla_kallor) return laddat ? <NotFoundPage /> : null
  return <AllaKallor />
}

function AllaKallor() {
  const { isLoggedIn } = useAuth()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [sok, setSok] = useState('')
  const [valtAmne, setValtAmne] = useState<string | null>(null)
  const [baraFoljda, setBaraFoljda] = useState(false)
  const [loggaInFor, setLoggaInFor] = useState<string | null>(null)
  const { foljer, foljda, sattFoljer, redo, valenLaddar, valenFel, sparar, fel, aterstall } =
    useFoljKallor()
  const kortId = useId()
  const flodeVal = useSattFlode()
  // Flaggan flode_val: välja enskilda flöden i en grupp man följer.
  const valjFloden = useFlags().flode_val && isLoggedIn
  const [oppnaFloden, setOppnaFloden] = useState<ReadonlySet<string>>(new Set())
  const lasdSpar = sparar || flodeVal.sparar
  // Följ-knappen som öppnade inloggningsrutan får tillbaka fokus när den stängs.
  const foljKnapp = useRef<HTMLElement | null>(null)
  // Ämnesraden scrollar i sidled på mobil. Sidans svep (öppna/stäng menyn)
  // lyssnar på <main> och skulle annars ta över svepet, så rörelser som börjar
  // i raden stannar där.
  const amnesRad = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const rad = amnesRad.current
    if (!rad) return
    const stanna = (e: TouchEvent) => e.stopPropagation()
    const typer = ['touchstart', 'touchmove', 'touchend'] as const
    typer.forEach((t) => rad.addEventListener(t, stanna))
    return () => typer.forEach((t) => rad.removeEventListener(t, stanna))
  }, [])
  // Med "Bara de jag följer" på ligger en källa man just slutat följa kvar tills
  // rutan ändras, så att knappen (och tangentbordsfokus) inte försvinner.
  const [kvar, setKvar] = useState<ReadonlySet<string>>(new Set())

  const swipeHandlers = useSwipeable({
    onSwipedRight: (e) => {
      if (e.initial[0] < 30) setSidebarOpen(true)
    },
    onSwipedLeft: () => setSidebarOpen(false),
    preventScrollOnSwipe: true,
    touchEventOptions: { passive: false },
  })

  const {
    data: sources = [],
    isPending,
    isError,
  } = useQuery<Source[]>({ queryKey: ['sources'], queryFn: fetchSources })
  const { data: amnen = [] } = useQuery({
    queryKey: ['amnen'],
    queryFn: fetchAmnen,
    staleTime: Infinity,
  })

  const grupper = useMemo(() => {
    const m = new Map<string, Source[]>()
    for (const s of sources.filter((s) => s.isActive)) {
      if (!m.has(s.shortName)) m.set(s.shortName, [])
      m.get(s.shortName)!.push(s)
    }
    return m
  }, [sources])

  const perAmne = useMemo(() => grupperaPerAmne(grupper, amnen), [grupper, amnen])
  const ids = (kortnamn: string) => (grupper.get(kortnamn) ?? []).map((s) => s.id)
  const antalFoljda = [...grupper.keys()].filter((k) => foljer(ids(k))).length

  const synliga = perAmne
    .filter(({ amne }) => valtAmne === null || amne === valtAmne)
    .map(({ amne, kortnamn }) => ({
      amne,
      kortnamn: kortnamn.filter(
        (k) =>
          matcharSok(k, grupper.get(k)!, sok) &&
          (!baraFoljda || !redo || foljer(ids(k)) || kvar.has(k)),
      ),
    }))
    .filter(({ kortnamn }) => kortnamn.length > 0)

  function tryckFolj(kortnamn: string, knapp: HTMLElement) {
    if (!isLoggedIn) {
      foljKnapp.current = knapp
      setLoggaInFor(kortnamn)
      return
    }
    if (!redo || lasdSpar) return
    flodeVal.aterstall()
    if (foljer(ids(kortnamn))) slutaFolja(kortnamn)
    else sattFoljer(ids(kortnamn), true)
  }

  function slutaFolja(kortnamn: string) {
    if (!redo || lasdSpar) return
    flodeVal.aterstall()
    if (baraFoljda) setKvar((k) => new Set(k).add(kortnamn))
    setOppnaFloden((o) => {
      const n = new Set(o)
      n.delete(kortnamn)
      return n
    })
    sattFoljer(ids(kortnamn), false)
  }

  function vaxlaFloden(kortnamn: string) {
    setOppnaFloden((o) => {
      const n = new Set(o)
      if (n.has(kortnamn)) n.delete(kortnamn)
      else n.add(kortnamn)
      return n
    })
  }

  const chip = (aktiv: boolean) =>
    `shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
      aktiv
        ? 'bg-violet-600 border-violet-600 text-white'
        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-violet-300'
    }`

  return (
    <div className="flex h-full bg-slate-50 dark:bg-slate-900">
      <Sidebar
        selectedShortName={null}
        onSelectSource={() => {}}
        viewMode="Allt"
        onSelectViewMode={() => {}}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />
      <main {...swipeHandlers} className="flex-1 overflow-y-auto select-none md:select-auto">
        <MobilTopBar onOpenSidebar={() => setSidebarOpen(true)} />
        <div className="bg-white dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 px-4 md:px-10 py-6">
          <div className="max-w-5xl mx-auto flex flex-col gap-4">
            <Link
              to="/"
              className="self-start text-sm font-semibold text-violet-700 dark:text-violet-400 hover:underline"
            >
              ← Till flödet
            </Link>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 className="text-2xl md:text-3xl font-bold text-slate-900 dark:text-white">
                  Alla källor
                </h1>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  {grupper.size} källor från myndigheter, regioner och kommuner.{' '}
                  {isLoggedIn
                    ? 'Följ de du vill ha i Mitt flöde.'
                    : 'Logga in för att följa källor i Mitt flöde.'}
                </p>
              </div>
              {redo && (
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  Du följer <strong>{antalFoljda}</strong>
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex flex-1 basis-72 items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2.5 focus-within:ring-2 focus-within:ring-violet-400">
                <svg
                  className="w-4 h-4 shrink-0 text-slate-500"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                  aria-hidden="true"
                >
                  <circle cx="11" cy="11" r="7" />
                  <path strokeLinecap="round" d="M20 20l-3.5-3.5" />
                </svg>
                <input
                  type="search"
                  value={sok}
                  onChange={(e) => setSok(e.target.value)}
                  placeholder="Sök på namn, t.ex. Läkemedelsverket"
                  aria-label="Sök källa"
                  className="flex-1 min-w-0 bg-transparent text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-500 outline-none"
                />
              </label>
              {redo && (
                <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={baraFoljda}
                    onChange={(e) => {
                      setBaraFoljda(e.target.checked)
                      setKvar(new Set())
                    }}
                    className="h-4 w-4 accent-violet-600"
                  />
                  Bara de jag följer
                </label>
              )}
            </div>
            <div
              ref={amnesRad}
              role="group"
              aria-label="Filtrera på ämne"
              className="flex gap-1.5 overflow-x-auto pb-1 -mx-4 px-4 md:mx-0 md:px-0 md:flex-wrap"
            >
              <button
                type="button"
                aria-pressed={valtAmne === null}
                onClick={() => setValtAmne(null)}
                className={chip(valtAmne === null)}
              >
                Alla ämnen
              </button>
              {perAmne.map(({ amne }) => (
                <button
                  key={amne}
                  type="button"
                  aria-pressed={valtAmne === amne}
                  onClick={() => setValtAmne(valtAmne === amne ? null : amne)}
                  className={chip(valtAmne === amne)}
                >
                  {amne}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="px-4 md:px-10 py-6">
          <div className="max-w-5xl mx-auto flex flex-col gap-7">
            {(fel || flodeVal.fel || valenFel) && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300"
              >
                {valenFel
                  ? 'Kunde inte hämta vilka källor du följer, så Följ är avstängt. Ladda om sidan för att försöka igen.'
                  : 'Kunde inte spara ändringen. Försök igen.'}
              </p>
            )}
            {isError ? (
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Kunde inte hämta källorna. Ladda om sidan för att försöka igen.
              </p>
            ) : isPending ? (
              <p className="text-sm text-slate-600 dark:text-slate-300">Hämtar källor…</p>
            ) : synliga.length === 0 ? (
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {baraFoljda && redo && antalFoljda === 0
                  ? 'Du följer inga källor än.'
                  : 'Inga källor matchar.'}
              </p>
            ) : (
              synliga.map(({ amne, kortnamn }) => (
                <section key={amne} className="flex flex-col gap-3">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    {amne}{' '}
                    <span className="font-medium text-slate-500 dark:text-slate-400">
                      · {kortnamn.length}
                    </span>
                  </h2>
                  <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 items-start">
                    {kortnamn.map((k) => {
                      const grupp = grupper.get(k)!
                      const f = redo && foljer(ids(k))
                      // Inloggad men valen inte hämtade: knappen syns men gör inget än.
                      const lasd = isLoggedIn && (!redo || lasdSpar)
                      const flöden = grupp.map((s) => s.name).filter((n) => n !== k)
                      // Följda flöden som admin pausat visas också, så att listan
                      // räknar likadant som profilen och servern.
                      const sorterade = sorteraFloden(
                        sources.filter(
                          (s) => s.shortName === k && (s.isActive || foljda.has(s.id)),
                        ),
                      )
                      const antalPa = sorterade.filter((s) => foljda.has(s.id)).length
                      const flodesLista = valjFloden && f && sorterade.length > 1
                      const oppen = flodesLista && oppnaFloden.has(k)
                      const listaId = `${kortId}-${[...grupper.keys()].indexOf(k)}`
                      return (
                        <li
                          key={k}
                          className={`flex flex-col gap-2.5 rounded-xl border bg-white dark:bg-slate-800 p-3.5 ${
                            oppen
                              ? 'border-violet-300 dark:border-violet-700'
                              : 'border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                                {k}
                              </p>
                              {flodesLista ? (
                                <button
                                  type="button"
                                  onClick={() => vaxlaFloden(k)}
                                  aria-expanded={oppen}
                                  aria-controls={listaId}
                                  className="mt-0.5 p-0 text-xs font-semibold text-violet-700 dark:text-violet-300 hover:underline"
                                >
                                  {antalPa} av {sorterade.length} flöden {oppen ? '▴' : '▾'}
                                </button>
                              ) : valjFloden && redo && grupp.length > 1 ? (
                                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                  {sorterade.map(flodesNamn).join(', ')}
                                </p>
                              ) : valjFloden && redo ? (
                                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                  Ett flöde, inget att välja
                                </p>
                              ) : (
                                flöden.length > 0 && (
                                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                    Även {flöden.join(', ')}
                                  </p>
                                )
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={(e) => tryckFolj(k, e.currentTarget)}
                              aria-disabled={lasd || undefined}
                              aria-pressed={isLoggedIn ? f : undefined}
                              aria-label={`Följ ${k}`}
                              className={`shrink-0 min-h-9 rounded-full border px-3 text-xs font-semibold whitespace-nowrap transition-colors aria-disabled:opacity-60 aria-disabled:cursor-wait ${
                                f
                                  ? 'border-violet-300 bg-violet-50 text-violet-700 dark:bg-violet-900/40 dark:text-violet-200 dark:border-violet-700'
                                  : 'border-slate-300 bg-white text-slate-700 hover:border-violet-400 dark:bg-slate-900 dark:text-slate-200 dark:border-slate-600'
                              }`}
                            >
                              {valenLaddar ? '…' : f ? 'Följer ✓' : '+ Följ'}
                            </button>
                          </div>
                          {oppen && (
                            <div
                              id={listaId}
                              className="border-t border-slate-100 dark:border-slate-700 pt-2.5"
                            >
                              <FlodesVal
                                kortnamn={k}
                                floden={sorterade}
                                aktiva={foljda}
                                lasd={lasd}
                                onVaxla={(id, pa) => {
                                  aterstall()
                                  flodeVal.sattFlode(id, pa)
                                }}
                                onSlutaFolja={() => slutaFolja(k)}
                                bekraftaText={`Det här är det sista flödet. Bockar du ur det slutar du följa ${k}.`}
                                bekraftaKnapp="Sluta följa"
                              />
                            </div>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </section>
              ))
            )}
          </div>
        </div>
      </main>
      {loggaInFor && (
        <LoggaInDialog
          kortnamn={loggaInFor}
          aterFokus={foljKnapp}
          onStang={() => setLoggaInFor(null)}
        />
      )}
    </div>
  )
}

function LoggaInDialog({
  kortnamn,
  aterFokus,
  onStang,
}: {
  kortnamn: string
  aterFokus: RefObject<HTMLElement | null>
  onStang: () => void
}) {
  const rubrikId = useId()
  const ruta = useRef<HTMLDivElement>(null)
  const forsta = useRef<HTMLAnchorElement>(null)
  // Senaste onStang i en ref, så effekten nedan bara körs när rutan öppnas och
  // fokus inte rycks tillbaka till Logga in när sidan ritas om.
  const stang = useRef(onStang)
  useEffect(() => {
    stang.current = onStang
  })

  useEffect(() => {
    const knapp = aterFokus.current
    forsta.current?.focus()
    function tangent(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        stang.current()
        return
      }
      if (e.key !== 'Tab' || !ruta.current) return
      // Fokusfälla: Tab cirkulerar mellan rutans länkar och knapp.
      const fokuserbara = [...ruta.current.querySelectorAll<HTMLElement>('a[href], button')]
      const forstaEl = fokuserbara[0]
      const sistaEl = fokuserbara[fokuserbara.length - 1]
      const aktivt = document.activeElement as HTMLElement | null
      if (!aktivt || !ruta.current.contains(aktivt)) {
        e.preventDefault()
        forstaEl?.focus()
      } else if (e.shiftKey && aktivt === forstaEl) {
        e.preventDefault()
        sistaEl?.focus()
      } else if (!e.shiftKey && aktivt === sistaEl) {
        e.preventDefault()
        forstaEl?.focus()
      }
    }
    document.addEventListener('keydown', tangent, true)
    return () => {
      document.removeEventListener('keydown', tangent, true)
      knapp?.focus()
    }
  }, [aterFokus])

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-slate-900/45" onClick={onStang} aria-hidden="true" />
      <div
        ref={ruta}
        role="dialog"
        aria-modal="true"
        aria-labelledby={rubrikId}
        className="relative w-full sm:max-w-sm rounded-t-2xl sm:rounded-2xl bg-white dark:bg-slate-800 px-5 pt-5 pb-7 flex flex-col gap-3 shadow-xl"
      >
        <h2 id={rubrikId} className="text-lg font-bold text-slate-900 dark:text-white">
          Följ {kortnamn}
        </h2>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          Med ett konto hamnar källan i Mitt flöde, och du ser vad som är nytt sedan sist på alla
          dina enheter.
        </p>
        <Link
          ref={forsta}
          to="/login?redirect=/kallor"
          className="rounded-xl bg-violet-600 hover:bg-violet-700 py-3 text-center text-[15px] font-semibold text-white"
        >
          Logga in
        </Link>
        <Link
          to="/register?redirect=/kallor"
          className="rounded-xl border border-violet-300 py-3 text-center text-[15px] font-semibold text-violet-700 dark:text-violet-300"
        >
          Skapa konto
        </Link>
        <button
          type="button"
          onClick={onStang}
          className="py-2 text-sm font-semibold text-slate-600 dark:text-slate-300"
        >
          Inte nu
        </button>
      </div>
    </div>
  )
}
