import { useState } from 'react'
import { Link } from 'react-router'
import { useFlags } from '../../context/FeatureFlagsContext'
import { useSiteSettings } from '../../hooks/useSiteSettings'
import { döljKontoruta, ärKontorutaDold } from '../../lib/kontoruta'

/** "Vill du ha ett eget flöde?" för besökare. */
export default function Kontoruta() {
  const { showLoginButton, showRegisterButton } = useSiteSettings()
  const flaggor = useFlags()
  const [dold, setDold] = useState(ärKontorutaDold)
  if (dold || (!showLoginButton && !showRegisterButton)) return null

  // Bara det som ett konto ger just nu.
  const ger = ['följa källor']
  if (flaggor.flode_sparat) ger.push('spara händelser')
  if (flaggor.notif_push) ger.push('få push när något händer')
  const text = ger.length > 1 ? `${ger.slice(0, -1).join(', ')} och ${ger.at(-1)}` : ger[0]

  return (
    <section className="mt-3 p-4 rounded-[14px] border bg-violet-50 border-violet-200 text-violet-700">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold">Vill du ha ett eget flöde?</h2>
        <button
          type="button"
          onClick={() => {
            döljKontoruta()
            setDold(true)
          }}
          aria-label="Stäng"
          className="w-8 h-8 -my-1.5 -mr-2 flex items-center justify-center"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
      <p className="mt-1.5 mb-3 text-[13px] leading-[1.45]">Logga in för att {text}.</p>
      <div className="flex items-center gap-3.5 text-sm font-semibold">
        {showLoginButton && (
          <Link
            to="/login"
            className="h-[38px] px-4 flex items-center rounded-[10px] bg-violet-600 text-white"
          >
            Logga in
          </Link>
        )}
        {showRegisterButton && (
          <Link to="/register" className="hover:underline">
            Skapa konto
          </Link>
        )}
      </div>
    </section>
  )
}
