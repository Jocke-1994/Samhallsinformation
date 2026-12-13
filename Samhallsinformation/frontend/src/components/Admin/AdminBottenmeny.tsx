import type { AdminRoll, AdminSection } from '../../lib/adminNavigering'
import { KORT_ETIKETT, menyFör } from '../../lib/adminBottenmeny'
import { MER_IKON, SIDIKON } from './adminSidikoner'

// Menyn längst ned på mobil (under md, där sidomenyn är dold). Högst fyra sidor
// som användaren själv väljer (sparas på kontot, se lib/adminBottenmeny), och
// Mer, som öppnar sidomenyn med alla sidor. Mer
// ligger alltid sist så att varje sida går att nå. En röd siffra på en ikon =
// antal saker att hantera där; en röd prick på Mer = någon sida under Mer har
// något att hantera.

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
  sidor,
  märken,
  merÖppen,
  onVälj,
  onMer,
}: {
  aktiv: AdminSection
  roll: AdminRoll
  /** Sparad meny från kontot; saknas den visas standardmenyn för rollen. */
  sidor?: AdminSection[] | null
  märken: Partial<Record<AdminSection, number>>
  merÖppen: boolean
  onVälj: (s: AdminSection) => void
  onMer: () => void
}) {
  const flikar = menyFör(roll, sidor).map((key) => ({
    key,
    etikett: KORT_ETIKETT[key],
    ikon: SIDIKON[key],
  }))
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
          {MER_IKON}
          {merHarNågot && (
            <span className="absolute -top-0.5 -right-1 w-2.5 h-2.5 rounded-full bg-red-500" />
          )}
        </span>
        Mer
      </button>
    </nav>
  )
}
