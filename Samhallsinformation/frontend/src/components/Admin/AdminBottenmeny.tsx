import type { ReactNode } from 'react'

import type { AdminRoll, AdminSection } from '../../lib/adminNavigering'

// Menyn längst ned på mobil (under md, där sidomenyn är dold). Fyra sidor man
// öppnar ofta på telefonen, och Mer, som öppnar sidomenyn med alla sidor. Mer
// ligger alltid sist så att varje sida går att nå. En röd siffra på en ikon =
// antal saker att hantera där; en röd prick på Mer = någon sida under Mer har
// något att hantera.

type Flik = { key: AdminSection; etikett: string; ikon: ReactNode }

const streck = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

const IKON: Record<string, ReactNode> = {
  hem: (
    <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden="true">
      <path {...streck} d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />
    </svg>
  ),
  justNu: (
    <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden="true">
      <path {...streck} d="M4 10v4a1 1 0 0 0 1 1h2l6 4V5L7 9H5a1 1 0 0 0-1 1zM17 9a4 4 0 0 1 0 6" />
    </svg>
  ),
  källor: (
    <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden="true">
      <path {...streck} d="M5 19a1 1 0 1 0 0-.01M4 11a9 9 0 0 1 9 9M4 4a16 16 0 0 1 16 16" />
    </svg>
  ),
  support: (
    <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden="true">
      <path {...streck} d="M4 5h16v11H9l-5 4z" />
    </svg>
  ),
  användare: (
    <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden="true">
      <path {...streck} d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0" />
    </svg>
  ),
  sök: (
    <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden="true">
      <path {...streck} d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4" />
    </svg>
  ),
  mer: (
    <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden="true">
      <path {...streck} d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  ),
}

// Fast ordning tills anpassningen (steg 7) byggs.
const FLIKAR: Record<AdminRoll, Flik[]> = {
  Admin: [
    { key: 'oversikt', etikett: 'Översikt', ikon: IKON.hem },
    { key: 'viktigt-nu', etikett: 'Just nu', ikon: IKON.justNu },
    { key: 'kallor', etikett: 'Källor', ikon: IKON.källor },
    { key: 'support-inbox', etikett: 'Support', ikon: IKON.support },
  ],
  Support: [
    { key: 'support-inbox', etikett: 'Support', ikon: IKON.support },
    { key: 'anvandare', etikett: 'Användare', ikon: IKON.användare },
    { key: 'handelsesok', etikett: 'Sök', ikon: IKON.sök },
  ],
}

function Siffra({ antal }: { antal: number }) {
  return (
    <span className="absolute -top-1 left-1/2 ml-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold leading-[18px] text-center">
      {antal > 99 ? '99+' : antal}
    </span>
  )
}

export default function AdminBottenmeny({
  aktiv,
  roll,
  märken,
  merÖppen,
  onVälj,
  onMer,
}: {
  aktiv: AdminSection
  roll: AdminRoll
  märken: Partial<Record<AdminSection, number>>
  merÖppen: boolean
  onVälj: (s: AdminSection) => void
  onMer: () => void
}) {
  const flikar = FLIKAR[roll]
  const iMenyn = new Set(flikar.map((f) => f.key))
  const aktivUnderMer = !iMenyn.has(aktiv)
  const merHarNågot = Object.entries(märken).some(
    ([nyckel, antal]) => !!antal && !iMenyn.has(nyckel as AdminSection),
  )

  const knappKlass = (vald: boolean) =>
    `relative flex-1 flex flex-col items-center justify-center gap-0.5 min-h-14 pt-1.5 pb-1 text-[11px] font-medium transition-colors ${
      vald ? 'text-violet-600' : 'text-slate-500'
    }`

  return (
    <nav
      aria-label="Adminmeny"
      className="md:hidden shrink-0 bg-white border-t border-slate-200 flex pb-[env(safe-area-inset-bottom)]"
    >
      {flikar.map((f) => {
        const antal = märken[f.key] ?? 0
        const vald = aktiv === f.key
        return (
          <button
            key={f.key}
            type="button"
            onClick={() => onVälj(f.key)}
            aria-current={vald ? 'page' : undefined}
            aria-label={antal ? `${f.etikett}, ${antal} att hantera` : f.etikett}
            className={knappKlass(vald)}
          >
            <span className="relative">
              {f.ikon}
              {!!antal && <Siffra antal={antal} />}
            </span>
            {f.etikett}
          </button>
        )
      })}
      <button
        type="button"
        onClick={onMer}
        aria-expanded={merÖppen}
        aria-label={merHarNågot ? 'Mer, något att hantera' : 'Mer'}
        className={knappKlass(aktivUnderMer || merÖppen)}
      >
        <span className="relative">
          {IKON.mer}
          {merHarNågot && (
            <span className="absolute -top-0.5 -right-1 w-2.5 h-2.5 rounded-full bg-red-500" />
          )}
        </span>
        Mer
      </button>
    </nav>
  )
}
