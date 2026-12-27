import { useEffect, useRef, type ReactNode } from 'react'

interface Props {
  titel: string
  undertitel?: string
  /** Saknas på sidor man kommer till direkt, t.ex. från ett mejl. */
  onTillbaka?: () => void
  /** Sant när sidan har en egen adress och inte ligger ovanpå startsidan. */
  egenSida?: boolean
  children: ReactNode
}

/** En sida på mobil med rubrik överst, oftast ovanpå startsidan och med tillbakapil. */
export default function Undersida({
  titel,
  undertitel,
  onTillbaka,
  egenSida = false,
  children,
}: Props) {
  const tillbakaRef = useRef<HTMLButtonElement>(null)
  // Startsidan under döljs, så fokus måste flyttas hit.
  useEffect(() => {
    if (!egenSida) tillbakaRef.current?.focus({ preventScroll: true })
  }, [egenSida])

  return (
    <div className="absolute inset-0 overflow-y-auto bg-[#f8fafc] dark:bg-slate-950 text-slate-900">
      <header
        className={`sticky top-0 z-10 flex items-center gap-1 min-h-[60px] py-2 pr-4 border-b border-slate-200 not-dark:bg-white dark:bg-slate-900 ${onTillbaka ? 'pl-1.5' : 'pl-4'}`}
      >
        {onTillbaka && (
          <button
            ref={tillbakaRef}
            type="button"
            onClick={onTillbaka}
            aria-label="Tillbaka"
            className="w-11 h-11 shrink-0 text-[26px] leading-none text-violet-600 dark:text-violet-300"
          >
            ‹
          </button>
        )}
        <div className="flex-1 min-w-0">
          <h1 className="text-lg font-bold leading-tight">{titel}</h1>
          {undertitel && <p className="text-xs text-slate-600">{undertitel}</p>}
        </div>
      </header>
      {children}
    </div>
  )
}
