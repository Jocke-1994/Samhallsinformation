import { useState, useMemo, useEffect } from 'react'
import { useTheme } from '../../context/ThemeContext'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useLocation, Link } from 'react-router'
import { fetchSources } from '../../api/sources'
import SourceButton from './SourceButton'
import SortableSourceButton from './SortableSourceButton'
import AmnesMeny from './AmnesMeny'
import { FeedbackModal } from '../Feedback/FeedbackButton'
import type { Source } from '../../types'
import { useAuth, type SystemRoll } from '../../context/AuthContext'
import { useFlags } from '../../context/FeatureFlagsContext'
import { isSektionSynlig } from '../../lib/featureFlags'
import { useSourceOrder } from '../../hooks/useSourceOrder'
import { useSiteSettings } from '../../hooks/useSiteSettings'
import { ALLA_HANDELSER_LABEL, MITT_FLODE_LABEL } from '../../lib/navLabels'
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  verticalListSortingStrategy,
  arrayMove,
  sortableKeyboardCoordinates,
} from '@dnd-kit/sortable'

interface Props {
  selectedShortName: string | null
  onSelectSource: (shortName: string | null) => void
  viewMode: 'Allt' | 'Mitt'
  onSelectViewMode: (mode: 'Allt' | 'Mitt') => void
  isOpen: boolean
  onClose: () => void
}

const PROFILE_SECTIONS = [
  { id: 'mina-kallor', label: 'Mina källor', icon: '🗂️' },
  { id: 'notifieringar', label: 'Notifieringar', icon: '🔔' },
  { id: 'konto', label: 'Konto', icon: '👤' },
  { id: 'uppdateringar', label: 'Uppdateringar', icon: '🔄' },
  { id: 'support', label: 'Support', icon: '💬' },
]

const ROLL_CONFIG: Record<SystemRoll, { label: string; färg: string; initial: string }> = {
  Admin: { label: 'Admin', färg: 'bg-red-100 text-red-700', initial: 'A' },
  Support: { label: 'Support', färg: 'bg-blue-100 text-blue-700', initial: 'S' },
  Användare: { label: 'Användare', färg: 'bg-violet-100 text-violet-700', initial: 'JO' },
}

function initialer(namn: string | null): string {
  if (!namn) return '?'
  const delar = namn.trim().split(/\s+/)
  const bokstäver = delar.length >= 2 ? delar[0][0] + delar[1][0] : delar[0].slice(0, 2)
  return bokstäver.toUpperCase()
}

const TILLÅTNA_VYN: Record<SystemRoll, SystemRoll[]> = {
  Admin: ['Admin', 'Support', 'Användare'],
  Support: ['Support', 'Användare'],
  Användare: ['Användare'],
}

export default function Sidebar({
  selectedShortName,
  onSelectSource,
  viewMode,
  onSelectViewMode,
  isOpen,
  onClose,
}: Props) {
  const navigate = useNavigate()
  const location = useLocation()
  const { isLoggedIn, roll, aktivVy, name, logout, byttVy } = useAuth()
  const { theme, setTheme } = useTheme()
  const flaggor = useFlags()
  const synligaSektioner = PROFILE_SECTIONS.filter((s) => isSektionSynlig(s.id, flaggor))
  const { showLoginButton, showRegisterButton } = useSiteSettings()
  const [dropdownÖppen, setDropdownÖppen] = useState(false)
  const [feedbackÖppen, setFeedbackÖppen] = useState(false)
  const [sorteraAktiv, setSorteraAktiv] = useState(false)
  const [inställningarÖppen, setInställningarÖppen] = useState(true)

  useEffect(() => {
    if (!isOpen) return
    const w = window as Window & { gtag?: (...args: unknown[]) => void }
    w.gtag?.('event', 'sidebar_open')
  }, [isOpen])

  const { data: sources = [] } = useQuery<Source[]>({
    queryKey: ['sources'],
    queryFn: fetchSources,
  })

  // Gruppera aktiva källor per myndighet (shortName) — bevarar ordningen från API:t
  const sourceGroups = useMemo(() => {
    const groups = new Map<string, Source[]>()
    for (const s of sources.filter((s) => s.isActive)) {
      if (!groups.has(s.shortName)) groups.set(s.shortName, [])
      groups.get(s.shortName)!.push(s)
    }
    return groups
  }, [sources])

  const shortNames = useMemo(() => [...sourceGroups.keys()], [sourceGroups])
  const [orderedNames, sparaOrdning] = useSourceOrder(shortNames, sourceGroups)

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (over && active.id !== over.id) {
      const oldIndex = orderedNames.indexOf(String(active.id))
      const newIndex = orderedNames.indexOf(String(over.id))
      sparaOrdning(arrayMove(orderedNames, oldIndex, newIndex))
    }
  }

  const isProfilePage = location.pathname === '/profil'
  const activeSection = isProfilePage
    ? (new URLSearchParams(location.search).get('section') ?? '')
    : ''

  const vynAttVälja = TILLÅTNA_VYN[roll].filter((v) => v !== aktivVy)

  function välj(vy: SystemRoll) {
    byttVy(vy)
    setDropdownÖppen(false)
    if (vy === 'Admin' || vy === 'Support') {
      navigate('/admin')
    } else {
      navigate('/')
    }
  }

  function hanteraLogout() {
    logout()
    setDropdownÖppen(false)
    navigate('/')
    onClose()
  }

  const aktivConfig = ROLL_CONFIG[aktivVy]

  return (
    <>
      {/* Backdrop — mobil */}
      <div
        className={`fixed inset-0 bg-black/30 z-40 md:hidden transition-opacity duration-200 ${isOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}`}
        onClick={onClose}
      />
      <nav
        className={`
      flex flex-col ${flaggor.meny_amnen ? 'w-64' : 'w-56'} bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-700 px-3 py-5 shrink-0
      fixed inset-y-0 left-0 z-50 transition-transform duration-200
      md:static md:translate-x-0 md:z-auto
      ${isOpen ? 'translate-x-0' : '-translate-x-full'}
    `}
      >
        {/* App-namn */}
        <div className="mb-4 pb-4 border-b border-slate-200 dark:border-slate-700 flex items-center">
          <div className="w-8 shrink-0" />
          <button
            onClick={() => {
              onSelectSource(null)
              onSelectViewMode('Allt')
              navigate('/')
              onClose()
            }}
            className={`flex-1 text-center text-lg font-extrabold tracking-tight transition-colors ${
              selectedShortName === null && !isProfilePage
                ? 'text-violet-700 dark:text-violet-400'
                : 'text-violet-600 dark:text-violet-500 hover:text-violet-700 dark:hover:text-violet-400'
            }`}
          >
            Samhällsinfo
          </button>
          <button
            onClick={() => setTheme(theme === 'light' || theme === 'tan' ? 'dark' : 'light')}
            title={
              theme === 'light' || theme === 'tan' ? 'Byt till mörkt läge' : 'Byt till ljust läge'
            }
            aria-label={
              theme === 'light' || theme === 'tan' ? 'Byt till mörkt läge' : 'Byt till ljust läge'
            }
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
          >
            {theme === 'light' || theme === 'tan' ? (
              <svg
                className="w-4 h-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"
                />
              </svg>
            ) : (
              <svg
                className="w-4 h-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <circle cx="12" cy="12" r="5" />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"
                />
              </svg>
            )}
          </button>
        </div>

        {/* Logga in / Skapa konto — endast för utloggade, alltid synligt (utanför scrollytan) */}
        {!isLoggedIn && (showLoginButton || showRegisterButton) && (
          <div className="mb-4">
            <div className="flex items-center gap-2 mb-2 px-1">
              <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wide">
                Konto
              </span>
            </div>
            <div className="flex flex-col gap-2">
              {showLoginButton && (
                <Link
                  to="/login"
                  onClick={onClose}
                  className="flex items-center gap-2 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium px-4 py-2 rounded-full shadow transition-colors w-full justify-center"
                >
                  <svg
                    className="w-4 h-4 shrink-0"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                    />
                  </svg>
                  Logga in
                </Link>
              )}
              {showRegisterButton && (
                <Link
                  to="/register"
                  onClick={onClose}
                  className="flex items-center gap-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-600 dark:hover:bg-slate-500 text-slate-600 dark:text-slate-100 text-sm font-medium px-4 py-2 rounded-full transition-colors w-full justify-center"
                >
                  <svg
                    className="w-4 h-4 shrink-0"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z"
                    />
                  </svg>
                  Skapa konto
                </Link>
              )}
            </div>
          </div>
        )}

        {/* Scrollbar innehållsyta — sources + knappar scrollar tillsammans */}
        <div className="flex-1 overflow-y-auto min-h-0 flex flex-col">
          {/* Inställningar — endast för inloggade */}
          {isLoggedIn && (
            <>
              <button
                onClick={() => setInställningarÖppen((v) => !v)}
                className="w-full flex items-center justify-center gap-1.5 py-3 text-xs font-bold text-slate-400 uppercase tracking-widest hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
              >
                Inställningar
                <svg
                  className={`w-3 h-3 shrink-0 transition-transform ${inställningarÖppen ? '' : '-rotate-90'}`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2.5}
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                </svg>
              </button>
              <div className="flex flex-col gap-0.5">
                {inställningarÖppen &&
                  synligaSektioner.map((s) => {
                    const isActive = activeSection === s.id
                    return (
                      <button
                        key={s.id}
                        onClick={() => {
                          navigate(`/profil?section=${s.id}`)
                          onClose()
                        }}
                        className={`
                      w-full text-left px-3 py-2 rounded-lg text-[13px] font-medium transition-all duration-150 flex items-center gap-2.5
                      ${
                        isActive
                          ? 'bg-violet-100 text-violet-700 font-semibold'
                          : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'
                      }
                    `}
                      >
                        <span className="text-sm leading-none">{s.icon}</span>
                        <span>{s.label}</span>
                      </button>
                    )
                  })}
                {roll === 'Admin' && (
                  <button
                    onClick={() => {
                      navigate('/admin')
                      onClose()
                    }}
                    className={`
                    w-full text-left px-3 py-2 rounded-lg text-[13px] font-medium transition-all duration-150 flex items-center gap-2.5
                    ${
                      location.pathname.startsWith('/admin')
                        ? 'bg-red-100 text-red-700 font-semibold'
                        : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'
                    }
                  `}
                  >
                    <span className="text-sm leading-none">⚙️</span>
                    <span>Adminpanel</span>
                  </button>
                )}
              </div>
              <div className="border-t border-slate-200 my-3" />
            </>
          )}

          {/* Källor — en knapp per myndighet oavsett antal feeds */}
          <div className="flex items-center justify-between px-3 py-3">
            <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Källor</p>
            {isLoggedIn && !flaggor.meny_amnen && (
              <button
                onClick={() => setSorteraAktiv((v) => !v)}
                title={sorteraAktiv ? 'Stäng sortering' : 'Sortera källor'}
                className={`p-1 rounded transition-colors ${sorteraAktiv ? 'text-violet-600' : 'text-slate-300 hover:text-slate-500'}`}
              >
                <svg
                  className="w-3.5 h-3.5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2.5}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M8 7l4-4 4 4M16 17l-4 4-4-4"
                  />
                </svg>
              </button>
            )}
          </div>
          <div className="flex flex-col gap-0.5">
            <SourceButton
              label={ALLA_HANDELSER_LABEL}
              active={selectedShortName === null && !isProfilePage && viewMode === 'Allt'}
              onClick={() => {
                onSelectSource(null)
                onSelectViewMode('Allt')
                navigate('/', { state: { shortName: null, viewMode: 'Allt' } })
                onClose()
              }}
            />
            {isLoggedIn && (
              <SourceButton
                label={MITT_FLODE_LABEL}
                active={selectedShortName === null && !isProfilePage && viewMode === 'Mitt'}
                onClick={() => {
                  onSelectSource(null)
                  onSelectViewMode('Mitt')
                  navigate('/', { state: { shortName: null, viewMode: 'Mitt' } })
                  onClose()
                }}
              />
            )}
            <div className="border-t border-slate-100 dark:border-slate-800 my-1" />
            {flaggor.meny_amnen ? (
              <AmnesMeny
                sourceGroups={sourceGroups}
                ordning={orderedNames}
                isLoggedIn={isLoggedIn}
                aktivKalla={isProfilePage ? null : selectedShortName}
                sparaOrdning={sparaOrdning}
                onOppnaAllaKallor={flaggor.alla_kallor ? onClose : undefined}
                onValjKalla={(shortName) => {
                  navigate('/', { state: { shortName } })
                  onSelectSource(shortName)
                  onClose()
                }}
              />
            ) : isLoggedIn ? (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleDragEnd}
              >
                <SortableContext items={orderedNames} strategy={verticalListSortingStrategy}>
                  {orderedNames.map((shortName) => {
                    const group = sourceGroups.get(shortName)
                    if (!group) return null
                    return (
                      <SortableSourceButton
                        key={shortName}
                        shortName={shortName}
                        sorteraAktiv={sorteraAktiv}
                        active={selectedShortName === shortName && !isProfilePage}
                        onClick={() => {
                          navigate('/', { state: { shortName } })
                          onSelectSource(shortName)
                          onClose()
                        }}
                      />
                    )
                  })}
                </SortableContext>
              </DndContext>
            ) : (
              [...sourceGroups.keys()].map((shortName) => (
                <SourceButton
                  key={shortName}
                  label={shortName}
                  active={selectedShortName === shortName && !isProfilePage}
                  onClick={() => {
                    navigate('/', { state: { shortName } })
                    onSelectSource(shortName)
                    onClose()
                  }}
                />
              ))
            )}
          </div>

          <div className="border-t border-slate-100 dark:border-slate-800 mt-2" />

          {/* Om, Nyheter, Hjälp & Feedback — direkt under källorna */}
          <div className="pt-2 flex flex-col gap-1">
            <Link
              to="/om"
              onClick={onClose}
              className="flex items-center gap-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-600 dark:hover:bg-slate-500 text-slate-600 dark:text-slate-100 text-sm font-medium px-4 py-2 rounded-full transition-colors w-full justify-center"
            >
              <svg
                className="w-4 h-4 shrink-0"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
              Om
            </Link>
            {!isLoggedIn && (
              <Link
                to="/uppdateringar"
                onClick={onClose}
                className="flex items-center gap-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-600 dark:hover:bg-slate-500 text-slate-600 dark:text-slate-100 text-sm font-medium px-4 py-2 rounded-full transition-colors w-full justify-center"
              >
                <svg
                  className="w-4 h-4 shrink-0"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
                Nyheter
              </Link>
            )}
            <button
              onClick={() => setFeedbackÖppen(true)}
              className="flex items-center gap-2 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium px-4 py-2 rounded-full shadow transition-colors w-full justify-center"
            >
              <svg
                className="w-4 h-4 shrink-0"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M7 8h10M7 12h6m-6 8l4-4h7a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2h2v4z"
                />
              </svg>
              {isLoggedIn ? 'Hjälp & Feedback' : 'Feedback'}
            </button>
          </div>
        </div>

        <FeedbackModal open={feedbackÖppen} onClose={() => setFeedbackÖppen(false)} />

        {/* Profilknapp med dropdown — endast för inloggade */}
        {isLoggedIn && (
          <div className="border-t border-slate-200 pt-3 mt-3 relative">
            {dropdownÖppen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setDropdownÖppen(false)} />
                <div className="absolute bottom-full left-0 right-0 mb-2 z-40 bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden">
                  {/* Användarprofil */}
                  <div className="px-4 py-3 flex items-center gap-3 border-b border-slate-100">
                    <div className="w-9 h-9 rounded-full bg-gradient-to-br from-violet-500 to-violet-700 flex items-center justify-center text-white text-xs font-bold shrink-0">
                      {initialer(name)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {name ?? 'Ditt namn'}
                      </p>
                      {aktivVy !== 'Användare' && (
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${aktivConfig.färg}`}
                        >
                          {aktivConfig.label}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Inställningar & konto — det knappens egen undertext lovar,
                  men som saknades helt innan: ingen annan yta i appen
                  länkade till /profil. */}
                  <Link
                    to="/profil"
                    onClick={() => {
                      setDropdownÖppen(false)
                      onClose()
                    }}
                    className="block w-full text-left px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 transition-colors border-b border-slate-100"
                  >
                    Inställningar &amp; konto
                  </Link>

                  {/* Rollväljare — visas bara om man har fler alternativ */}
                  {vynAttVälja.length > 0 && (
                    <div className="px-3 py-2 border-b border-slate-100">
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5 px-1">
                        Byt vy
                      </p>
                      <div className="flex flex-col gap-0.5">
                        {TILLÅTNA_VYN[roll].map((vy) => (
                          <button
                            key={vy}
                            onClick={() => välj(vy)}
                            className={`w-full text-left px-3 py-2 rounded-lg text-sm font-medium transition-colors flex items-center justify-between ${
                              vy === aktivVy
                                ? 'bg-violet-50 text-violet-700'
                                : 'text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            <span>{ROLL_CONFIG[vy].label}</span>
                            {vy === aktivVy && <span className="text-violet-400 text-xs">●</span>}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Logga ut */}
                  {isLoggedIn && (
                    <button
                      onClick={hanteraLogout}
                      className="w-full text-left px-4 py-2.5 text-sm text-red-500 hover:bg-red-50 transition-colors"
                    >
                      Logga ut
                    </button>
                  )}
                </div>
              </>
            )}

            <button
              onClick={() => setDropdownÖppen((v) => !v)}
              className={`
            w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-150
            ${dropdownÖppen ? 'bg-slate-100' : 'hover:bg-slate-100 text-slate-700'}
          `}
            >
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-violet-500 to-violet-700 flex items-center justify-center text-white text-xs font-bold shrink-0 shadow-sm">
                {isLoggedIn ? initialer(name) : '?'}
              </div>
              <div className="text-left min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900 truncate">Min profil</p>
                <p className="text-xs text-slate-400 truncate">
                  {isLoggedIn ? 'Inställningar & konto' : 'Logga in för att fortsätta'}
                </p>
              </div>
              {isLoggedIn && roll !== 'Användare' && (
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${aktivConfig.färg}`}
                >
                  {aktivConfig.initial !== 'JO' ? aktivConfig.initial : aktivVy.substring(0, 1)}
                </span>
              )}
            </button>
          </div>
        )}
      </nav>
    </>
  )
}
