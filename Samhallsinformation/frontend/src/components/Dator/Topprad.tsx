import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '../../context/AuthContext'
import { useSiteSettings } from '../../hooks/useSiteSettings'
import { platsetikett } from '../../lib/laget'
import Sokfalt from '../NewsFeed/Sokfalt'
import { RAM, YTA } from './stil'
import Utseende from './Utseende'

interface Props {
  platser: string[]
  /** Saknas när platsfiltret är avstängt. */
  onVäljPlats?: () => void
  /** Sökordet när träffarna visas, annars tomt. */
  sökt: string
  onSök: (ord: string) => void
}

/** Överst på startsidan på dator: namn, sök, plats och konto. */
export default function Topprad({ platser, onVäljPlats, sökt, onSök }: Props) {
  const { isLoggedIn } = useAuth()
  const { showLoginButton } = useSiteSettings()
  return (
    <header
      className={`relative z-20 h-16 shrink-0 flex items-center gap-5 px-6 border-b ${YTA} ${RAM}`}
    >
      <Link to="/" className="shrink-0 w-[216px] text-lg font-bold">
        Samhällsinformation
      </Link>
      <Sokfalt key={sökt} vy="dator" sökt={sökt} onSök={onSök} />
      <div className="flex-1" />
      {onVäljPlats && (
        <button
          type="button"
          onClick={onVäljPlats}
          aria-label={`Plats: ${platsetikett(platser)}. Byt plats`}
          className="shrink-0 whitespace-nowrap px-3.5 py-2 rounded-full border text-[13px] font-semibold bg-violet-50 border-violet-200 text-violet-700"
        >
          {platsetikett(platser)} ▾
        </button>
      )}
      {isLoggedIn ? (
        <Kontomeny />
      ) : (
        showLoginButton && (
          <Link
            to="/login"
            className="shrink-0 whitespace-nowrap h-[38px] px-4 flex items-center rounded-[10px] bg-violet-600 text-white text-sm font-semibold"
          >
            Logga in
          </Link>
        )
      )}
    </header>
  )
}

function Kontomeny() {
  const { name, roll, aktivVy, byttVy, logout } = useAuth()
  const navigate = useNavigate()
  const [öppen, setÖppen] = useState(false)
  const rot = useRef<HTMLDivElement>(null)
  const knapp = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!öppen) return
    function utanför(e: MouseEvent) {
      if (!rot.current?.contains(e.target as Node)) setÖppen(false)
    }
    function tangent(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      setÖppen(false)
      knapp.current?.focus()
    }
    document.addEventListener('mousedown', utanför)
    document.addEventListener('keydown', tangent)
    return () => {
      document.removeEventListener('mousedown', utanför)
      document.removeEventListener('keydown', tangent)
    }
  }, [öppen])

  const rad =
    'block w-full px-3 py-2.5 rounded-lg text-left text-sm text-slate-700 not-dark:hover:bg-slate-100 dark:hover:bg-slate-800'

  return (
    <div ref={rot} className="relative">
      <button
        ref={knapp}
        type="button"
        onClick={() => setÖppen((v) => !v)}
        aria-expanded={öppen}
        aria-label="Ditt konto"
        className="block w-9 h-9 rounded-full bg-violet-600 text-white text-sm font-bold"
      >
        {name?.trim().charAt(0).toUpperCase() || '?'}
      </button>
      {öppen && (
        <div
          className={`absolute right-0 top-full mt-2 w-60 p-1.5 rounded-xl border shadow-xl ${YTA} ${RAM}`}
        >
          <p className="px-3 py-2.5 text-sm font-semibold truncate">{name ?? 'Ditt konto'}</p>
          <div className={`border-t pt-1 ${RAM}`}>
            <Link to="/profil" className={rad}>
              Konto och inställningar
            </Link>
            {roll !== 'Användare' && (
              <button
                type="button"
                onClick={() => {
                  if (aktivVy === 'Användare') byttVy(roll)
                  navigate('/admin')
                }}
                className={rad}
              >
                Adminpanel
              </button>
            )}
            <Utseende klass={rad} />
          </div>
          <div className={`border-t mt-1 pt-1 ${RAM}`}>
            <button
              type="button"
              onClick={() => {
                logout()
                navigate('/')
              }}
              className={rad}
            >
              Logga ut
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
