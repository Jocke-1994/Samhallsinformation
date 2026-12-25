import type { ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useAuth } from '../../context/AuthContext'
import { useTheme } from '../../context/ThemeContext'
import {
  KONTOSIDOR,
  visaBottenmeny,
  visarSök,
  visarÄmnen,
  type BottenmenyVal,
} from '../../lib/bottenmeny'

// Menyn längst ned på mobil i den nya designen (flaggan ny_design). Den ersätter
// inte sidomenyn: den öppnas från fliken Ämnen, så att allt som går att nå i dag
// går att nå även här.

function Ikon({ children }: { children: ReactNode }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

const LÄGET = (
  <Ikon>
    <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />
  </Ikon>
)
const ÄMNEN = (
  <Ikon>
    <rect x="4" y="4" width="7" height="7" rx="1.5" />
    <rect x="13" y="4" width="7" height="7" rx="1.5" />
    <rect x="4" y="13" width="7" height="7" rx="1.5" />
    <rect x="13" y="13" width="7" height="7" rx="1.5" />
  </Ikon>
)
const SÖK = (
  <Ikon>
    <circle cx="11" cy="11" r="6" />
    <path d="M20 20l-4.5-4.5" />
  </Ikon>
)
const KONTO = (
  <Ikon>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
  </Ikon>
)
const MER = (
  <Ikon>
    <circle cx="5" cy="12" r="1.2" />
    <circle cx="12" cy="12" r="1.2" />
    <circle cx="19" cy="12" r="1.2" />
  </Ikon>
)

function Flik({
  etikett,
  ikon,
  vald,
  onClick,
}: {
  etikett: string
  ikon: ReactNode
  vald: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={vald ? 'page' : undefined}
      className={`flex-1 flex flex-col items-center justify-center gap-0.5 min-h-14 pt-1.5 pb-1 text-[11px] transition-colors ${
        vald
          ? 'font-semibold not-dark:text-violet-700 dark:text-violet-400'
          : 'font-medium text-slate-600 dark:text-slate-400'
      }`}
    >
      <span
        className={`flex rounded-full px-4 py-1 ${vald ? 'bg-violet-100 dark:bg-violet-100' : ''}`}
      >
        {ikon}
      </span>
      {etikett}
    </button>
  )
}

export default function Bottenmeny() {
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const { isLoggedIn } = useAuth()
  const { nyDesign } = useTheme()

  if (!visaBottenmeny(pathname, nyDesign)) return null

  const params = new URLSearchParams(search)
  const sök = pathname === '/' && visarSök(params)
  const ämnen = pathname === '/' && !sök && visarÄmnen(params)

  const tillStartsidan = (val: BottenmenyVal, adress: string) =>
    navigate(adress, { state: { bottenmeny: val } })

  return (
    <nav
      aria-label="Meny"
      className="md:hidden shrink-0 flex not-dark:bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-700 px-1 pb-[env(safe-area-inset-bottom)]"
    >
      <Flik
        etikett="Läget"
        ikon={LÄGET}
        vald={pathname === '/' && !ämnen && !sök}
        onClick={() => tillStartsidan('läget', '/')}
      />
      <Flik
        etikett="Ämnen"
        ikon={ÄMNEN}
        vald={ämnen}
        onClick={() => tillStartsidan('ämnen', '/?vy=amnen')}
      />
      <Flik etikett="Sök" ikon={SÖK} vald={sök} onClick={() => tillStartsidan('sök', '/?vy=sok')} />
      <Flik
        etikett={isLoggedIn ? 'Konto' : 'Mer'}
        ikon={isLoggedIn ? KONTO : MER}
        vald={KONTOSIDOR.includes(pathname)}
        onClick={() => navigate('/profil')}
      />
    </nav>
  )
}
