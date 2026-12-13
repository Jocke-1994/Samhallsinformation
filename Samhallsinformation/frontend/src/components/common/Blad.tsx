import { useEffect, useId, useRef, type ReactNode } from 'react'

// Ett blad som glider upp underifrån på mobil och visas som en dialog i mitten
// på större skärmar. Escape och tryck utanför stänger. Fokus flyttas in i bladet
// när det öppnas och tillbaka när det stängs.

export default function Blad({
  rubrik,
  onStäng,
  children,
  bredd = 'max-w-lg',
}: {
  /** Rubriken som skärmläsare läser upp för dialogen. Visas överst i bladet. */
  rubrik: ReactNode
  onStäng: () => void
  children: ReactNode
  bredd?: string
}) {
  const rubrikId = useId()
  const ruta = useRef<HTMLDivElement>(null)
  const stängRef = useRef(onStäng)
  useEffect(() => {
    stängRef.current = onStäng
  })

  useEffect(() => {
    const tidigare = document.activeElement as HTMLElement | null
    ruta.current?.focus()
    function vidTangent(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        stängRef.current()
      }
    }
    document.addEventListener('keydown', vidTangent)
    return () => {
      document.removeEventListener('keydown', vidTangent)
      tidigare?.focus?.()
    }
  }, [])

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4">
      <div className="absolute inset-0 bg-black/50" onClick={onStäng} aria-hidden="true" />
      <div
        ref={ruta}
        role="dialog"
        aria-modal="true"
        aria-labelledby={rubrikId}
        tabIndex={-1}
        className={`relative w-full ${bredd} max-h-[88vh] overflow-y-auto bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl outline-none pb-[env(safe-area-inset-bottom)]`}
      >
        <div
          className="sm:hidden w-10 h-1 rounded-full bg-slate-300 mx-auto mt-2.5"
          aria-hidden="true"
        />
        <div className="flex items-start gap-3 px-5 pt-3 sm:pt-5">
          <div id={rubrikId} className="flex-1 min-w-0">
            {rubrik}
          </div>
          <button
            type="button"
            onClick={onStäng}
            aria-label="Stäng"
            className="shrink-0 -mr-2 w-9 h-9 rounded-full flex items-center justify-center text-slate-400 hover:bg-slate-100"
          >
            ✕
          </button>
        </div>
        <div className="px-5 pb-5 pt-3">{children}</div>
      </div>
    </div>
  )
}
